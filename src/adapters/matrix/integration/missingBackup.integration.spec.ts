// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient } from 'matrix-js-sdk'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'

import { chatPorts } from './chatPorts'
import { registerUser } from './registerUser'
import { type MatrixCredentials } from '../matrixLogin'
import { startMatrixChat, type MatrixChat } from '../startMatrixChat'

const HOMESERVER = 'http://127.0.0.1:8008'
const USER = `dave${String(Date.now())}`
const PASSWORD = 'password'

async function startDevice(): Promise<{ chat: MatrixChat; app: ChatApp }> {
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
  const app = createChatApp({
    ...chatPorts(chat.repository),
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    verification: chat.verification,
    analytics: new InMemoryAnalytics()
  })
  return { chat, app }
}

describe('an account with a secret storage but no key backup', () => {
  const devices: MatrixChat[] = []

  afterAll(() => {
    for (const device of devices) device.stop()
  })

  it('gets its backup when a device is verified with the typed key', async () => {
    await registerUser(HOMESERVER, USER, PASSWORD)
    const first = await startDevice()
    devices.push(first.chat)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(`Recovery setup failed: ${setUp.error}`)
    // What another client leaves: the identity in the secret storage, no
    // backup on the server and no backup key in the storage
    const crypto = first.chat.client.getCrypto()
    const backup = await crypto?.getKeyBackupInfo()
    if (backup?.version) await crypto?.deleteKeyBackupVersion(backup.version)
    await first.chat.client.setAccountData('m.megolm_backup.v1', {})
    first.chat.stop()

    const second = await startDevice()
    devices.push(second.chat)
    expect(await second.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: false,
      hasKeyBackup: false,
      hasSecretStorage: true
    })

    const verified = await second.app.encryption.verifyDevice(
      setUp.recoveryKey,
      'keyboard'
    )

    expect(verified).toEqual({ ok: true })
    expect(await second.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: true,
      hasKeyBackup: true
    })
  }, 60_000)
})
