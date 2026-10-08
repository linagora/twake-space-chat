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
import { makeUnlockDevice } from '@/application/useCases/unlockDevice'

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

async function startDevice(user: string = USER): Promise<{
  chat: MatrixChat
  app: ChatApp
  vault: TomRecoveryVault
}> {
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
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
    // Several messages: with sliding sync the SDK reads only the last one
    // by itself, the screen must get the others read too
    for (const text of ['secret history 1', 'secret history 2', 'secret 3']) {
      await first.app.sendMessage(roomId, text, { input: 'keyboard' })
    }
    await backedUp
    first.chat.stop()

    // Second device: nobody types the key
    const second = await startDevice()
    const secondOutcome = await second.app.unlockDevice?.()
    const view = await waitFor(async () => {
      const current = await second.app.fetchChatView(roomId)
      return current?.messages.every(message => message.undecryptable === null)
        ? current
        : false
    })
    second.chat.stop()

    expect(firstOutcome).toEqual({ status: 'set_up' })
    expect(storedKey).not.toBe(null)
    expect(secondOutcome).toEqual({ status: 'verified_from_vault' })
    expect(view.messages.map(message => message.text)).toEqual([
      'secret history 1',
      'secret history 2',
      'secret 3'
    ])
  }, 120_000)

  it('lets two devices of a new account start at once: both end up verified, one key kept', async () => {
    // What the e2e suite does with two workers signing in as the same new
    // user: ToM keeps one key, so the device whose key it refuses must take
    // the other's instead of building a second secret storage
    const user = `erin${String(Date.now())}`
    await registerUser(HOMESERVER, user, PASSWORD)
    const [one, two] = await Promise.all([startDevice(user), startDevice(user)])

    // The use case with its steps recorded: a race is only readable with them
    const steps: string[] = []
    const started = Date.now()
    const unlock = (
      name: string,
      device: typeof one
    ): ReturnType<typeof makeUnlockDevice> =>
      makeUnlockDevice({
        encryption: device.chat.encryption,
        recoveryVault: device.vault,
        onStep: (step, detail) => {
          steps.push(
            `${String(Date.now() - started)}ms ${name} ${step} ${detail}`
          )
        }
      })
    const outcomes = await Promise.all([
      unlock('one', one)(),
      unlock('two', two)()
    ])
    const securities = await Promise.all([
      one.app.fetchDeviceSecurity(),
      two.app.fetchDeviceSecurity()
    ])
    const storedKey = await one.vault.fetchRecoveryKey()
    one.chat.stop()
    two.chat.stop()

    for (const outcome of outcomes) {
      // The steps say what went wrong: a plain status would not
      expect([outcome.status, ...steps]).toContain(
        outcome.status === 'set_up' ? 'set_up' : 'verified_from_vault'
      )
    }
    expect(securities.every(security => security.isDeviceVerified)).toBe(true)
    expect(storedKey).not.toBe(null)
  }, 120_000)

  it('makes the backup for an account whose setup was cut short, from the key ToM keeps', async () => {
    const user = `gus${String(Date.now())}`
    await registerUser(HOMESERVER, user, PASSWORD)
    const first = await startDevice(user)
    expect((await first.app.unlockDevice?.())?.status).toBe('set_up')
    // The first device dies before its backup key reaches the secret
    // storage: the backup is gone, the storage has no key for it
    const crypto = first.chat.client.getCrypto()
    const version = (await crypto?.getKeyBackupInfo())?.version
    if (!crypto || !version) throw new Error('No backup to remove')
    await crypto.deleteKeyBackupVersion(version)
    await first.chat.client.setAccountData('m.megolm_backup.v1', {})
    first.chat.stop()

    const second = await startDevice(user)
    const outcome = await makeUnlockDevice({
      encryption: second.chat.encryption,
      recoveryVault: second.vault,
      wait: () => Promise.resolve()
    })()
    const security = await second.app.fetchDeviceSecurity()
    const backup = await second.chat.client.getCrypto()?.getKeyBackupInfo()
    second.chat.stop()

    expect(outcome).toEqual({ status: 'verified_from_vault' })
    expect(security.isDeviceVerified).toBe(true)
    expect(backup?.version).toBeDefined()
  }, 120_000)

  it('starts over when ToM keeps a key of a device that built nothing', async () => {
    const user = `hal${String(Date.now())}`
    await registerUser(HOMESERVER, user, PASSWORD)
    const device = await startDevice(user)
    expect(await device.vault.saveRecoveryKey('EsTx dead key')).toEqual({
      ok: true
    })

    const outcome = await makeUnlockDevice({
      encryption: device.chat.encryption,
      recoveryVault: device.vault,
      wait: () => Promise.resolve()
    })()
    const security = await device.app.fetchDeviceSecurity()
    const kept = await device.vault.fetchRecoveryKey()
    device.chat.stop()

    expect(outcome).toEqual({ status: 'set_up' })
    expect(security.isDeviceVerified).toBe(true)
    expect(kept).not.toBe('EsTx dead key')
    expect(kept).not.toBe(null)
  }, 120_000)

  it('lets go of a key whose setup failed, so that a real one can be kept', async () => {
    const user = `fay${String(Date.now())}`
    await registerUser(HOMESERVER, user, PASSWORD)
    const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password: PASSWORD
    })
    const vault = new TomRecoveryVault(
      TOM,
      () => `Bearer ${response.access_token}`
    )

    expect(await vault.saveRecoveryKey('dead key')).toEqual({ ok: true })
    expect(await vault.saveRecoveryKey('other')).toEqual({
      ok: false,
      error: 'already_kept'
    })
    await vault.deleteRecoveryKey()
    expect(await vault.fetchRecoveryKey()).toBe(null)
    expect(await vault.saveRecoveryKey('real key')).toEqual({ ok: true })
    expect(await vault.fetchRecoveryKey()).toBe('real key')
  }, 30_000)
})
