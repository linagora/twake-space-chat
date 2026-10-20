// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient, Direction } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { type SetUpRecoveryResult } from '@/application/ports/Encryption'
import { type DeviceSecurity } from '@/domain/encryption'

import { chatPorts } from './chatPorts'
import { registerUser } from './registerUser'
import { type MatrixCredentials } from '../matrixLogin'
import { startMatrixChat, type MatrixChat } from '../startMatrixChat'
import { waitFor } from './chatUsers'

const HOMESERVER = 'http://127.0.0.1:8008'
// A new user on every run: the account starts without any encryption set up
const USER = `carol${String(Date.now())}`
const PASSWORD = 'password'
async function signIn(): Promise<MatrixCredentials> {
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: USER },
    password: PASSWORD
  })
  return {
    homeserverUrl: HOMESERVER,
    userId: response.user_id,
    deviceId: response.device_id,
    accessToken: response.access_token
  }
}

describe('end-to-end encryption on a real Synapse', () => {
  let firstDevice: MatrixChat
  let secondDevice: MatrixChat
  let app: ChatApp
  let firstApp: ChatApp
  let securityAfterSetUp: DeviceSecurity
  let secondSetUp: SetUpRecoveryResult
  let recoveryKey: string
  let roomId: string
  const analytics = new InMemoryAnalytics()

  beforeAll(async () => {
    await registerUser(HOMESERVER, USER, PASSWORD)

    // First device: the account has no encryption yet, the app sets it up
    firstDevice = await startMatrixChat(await signIn(), {
      useIndexedDB: false,
      // As the app asks for the password again when Synapse wants it
      reauthenticate: async makeRequest => {
        await makeRequest({
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: USER },
          password: PASSWORD
        })
      }
    })
    firstApp = createChatApp({
      ...chatPorts(firstDevice.repository),
      roomManagement: firstDevice.roomManagement,
      encryption: firstDevice.encryption,
      verification: firstDevice.verification,
      analytics
    })
    const setUp = await firstApp.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(`Recovery setup failed: ${setUp.error}`)
    recoveryKey = setUp.recoveryKey
    // Seen before this device stops, as the later tests do not touch it
    securityAfterSetUp = await firstApp.encryption.fetchDeviceSecurity()
    secondSetUp = await firstApp.encryption.setUpRecovery('pointer')

    // An encrypted room, and a message written before the second device exists
    roomId = (
      await firstDevice.client.createRoom({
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
    // The room appears before its state: wait for the encryption event
    await waitFor(() =>
      Promise.resolve(
        firstDevice.client.getRoom(roomId)?.hasEncryptionStateEvent()
      )
    )
    // The keys of the message must be in the backup, and the first device must
    // not be there to hand them over: the second one only has the backup
    const backedUp = new Promise<void>(resolve => {
      firstDevice.client.on(
        CryptoEvent.KeyBackupSessionsRemaining,
        remaining => {
          if (remaining === 0) resolve()
        }
      )
    })
    await firstDevice.client.sendTextMessage(roomId, 'secret history')
    await backedUp
    firstDevice.stop()

    // Second device: a new sign-in of the same user, as after a logout
    secondDevice = await startMatrixChat(await signIn(), {
      useIndexedDB: false
    })
    app = createChatApp({
      ...chatPorts(secondDevice.repository),
      roomManagement: secondDevice.roomManagement,
      encryption: secondDevice.encryption,
      verification: secondDevice.verification,
      analytics
    })
  }, 120_000)

  afterAll(async () => {
    // The verification restores the whole backup in the background, which
    // nothing awaits: let it end before the client stops
    await new Promise(resolve => setTimeout(resolve, 2000))
    secondDevice.stop()
  })

  it('sets up the recovery of a new account, and never replaces it', () => {
    expect(recoveryKey).not.toBe('')
    expect(securityAfterSetUp).toEqual({
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    })
    expect(secondSetUp).toEqual({ ok: false, error: 'already_set_up' })
    expect(analytics.events.map(event => event.name)).toContain(
      'recovery_setup_succeeded'
    )
  })

  it('sends the message encrypted, never in clear text', async () => {
    const history = await secondDevice.client.createMessagesRequest(
      roomId,
      null,
      10,
      Direction.Backward
    )
    const message = history.chunk.find(event =>
      ['m.room.message', 'm.room.encrypted'].includes(event.type)
    )

    expect(message?.type).toBe('m.room.encrypted')
    expect(JSON.stringify(message?.content)).not.toContain('secret history')
  })

  it('shows a message it cannot read, with the reason', async () => {
    const view = await waitFor(async () => {
      const current = await app.messages.fetchChatView(roomId)
      return current?.messages.length ? current : false
    })

    expect(view.messages[0]).toMatchObject({
      text: '',
      undecryptable: 'missing_keys'
    })
    expect(await app.encryption.fetchDeviceSecurity()).toEqual({
      isDeviceVerified: false,
      hasKeyBackup: true,
      hasSecretStorage: true
    })
  })

  it('refuses a recovery key that is not the one of the account', async () => {
    const other = await secondDevice.client
      .getCrypto()
      ?.createRecoveryKeyFromPassphrase()

    const result = await app.encryption.verifyDevice(
      other?.encodedPrivateKey ?? '',
      'keyboard'
    )

    expect(result).toEqual({ ok: false, error: 'invalid_key' })
    expect(await app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: false
    })
  })

  it('verifies the device with the recovery key and reads the history', async () => {
    const formatted = recoveryKey.replace(/(.{4})/g, '$1 ')

    const result = await app.encryption.verifyDevice(formatted, 'keyboard')
    const view = await waitFor(async () => {
      const current = await app.messages.fetchChatView(roomId)
      return current?.messages[0]?.text === 'secret history' && current
    })

    expect(result).toEqual({ ok: true })
    // The signature of this device comes back from the server with the sync
    const security = await waitFor(async () => {
      const current = await app.encryption.fetchDeviceSecurity()
      return current.isDeviceVerified && current
    })
    expect(security).toMatchObject({ isDeviceVerified: true })
    expect(view.messages[0]?.undecryptable).toBe(null)
    expect(analytics.events.map(event => event.name)).toContain(
      'device_verification_succeeded'
    )
  })
})
