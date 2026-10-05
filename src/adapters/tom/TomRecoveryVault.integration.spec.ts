// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { registerUser } from '@/adapters/matrix/integration/registerUser'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import {
  startMatrixChat,
  type MatrixChat
} from '@/adapters/matrix/startMatrixChat'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'

import { TomRecoveryVault } from './TomRecoveryVault'

const HOMESERVER = 'http://127.0.0.1:8008'
const TOM = 'http://127.0.0.1:3001'
const USER = `dora${String(Date.now())}`
const PASSWORD = 'password'
const POLL_TIMEOUT_MS = 40_000

async function waitFor<T>(read: () => Promise<T | null | false>): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out')
    await new Promise(resolve => setTimeout(resolve, 500))
  }
}

async function startDevice(): Promise<{
  chat: MatrixChat
  app: ChatApp
  vault: TomRecoveryVault
}> {
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: USER },
    password: PASSWORD
  })
  const credentials: MatrixCredentials = {
    homeserverUrl: HOMESERVER,
    userId: response.user_id,
    deviceId: response.device_id,
    accessToken: response.access_token
  }
  const chat = await startMatrixChat(credentials, { useIndexedDB: false })
  const vault = new TomRecoveryVault(
    TOM,
    () => `Bearer ${credentials.accessToken}`
  )
  const app = createChatApp({
    chatRepository: chat.repository,
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    analytics: new InMemoryAnalytics(),
    recoveryVault: vault
  })
  return { chat, app, vault }
}

describe('the recovery key kept by a real ToM server', () => {
  it('lets a second device read the history without asking for the key', async () => {
    await registerUser(HOMESERVER, USER, PASSWORD)

    // First device of a new account: sets encryption up, ToM keeps the key
    const first = await startDevice()
    expect(await first.vault.fetchRecoveryKey()).toBe(null)
    const firstOutcome = await first.app.unlockDevice?.()
    const storedKey = await first.vault.fetchRecoveryKey()

    const roomId = (
      await first.chat.client.createRoom({
        name: 'Secret',
        initial_state: [
          {
            type: 'm.room.encryption',
            state_key: '',
            content: { algorithm: 'm.megolm.v1.aes-sha2' }
          }
        ]
      })
    ).room_id
    await waitFor(() =>
      Promise.resolve(
        first.chat.client.getRoom(roomId)?.hasEncryptionStateEvent()
      )
    )
    const backedUp = new Promise<void>(resolve => {
      first.chat.client.on(
        CryptoEvent.KeyBackupSessionsRemaining,
        remaining => {
          if (remaining === 0) resolve()
        }
      )
    })
    await first.app.sendMessage(roomId, 'secret history', 'keyboard')
    await backedUp
    first.chat.stop()

    // Second device: nobody types the key
    const second = await startDevice()
    const secondOutcome = await second.app.unlockDevice?.()
    const view = await waitFor(async () => {
      const current = await second.app.fetchChatView(roomId)
      return current?.messages[0]?.text === 'secret history' && current
    })
    second.chat.stop()

    expect(firstOutcome).toEqual({ status: 'set_up' })
    expect(storedKey).not.toBe(null)
    expect(secondOutcome).toEqual({ status: 'verified_from_vault' })
    expect(view.messages[0]?.undecryptable).toBe(null)
  }, 120_000)
})
