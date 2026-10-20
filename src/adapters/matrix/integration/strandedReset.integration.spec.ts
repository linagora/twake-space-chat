// Needs the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient, Method } from 'matrix-js-sdk'

import { makeUnlockDevice } from '@/application/useCases/unlockDevice'

import { startUser, type ChatUser } from './chatUsers'
import { registerUser } from './registerUser'

const HOMESERVER = 'http://127.0.0.1:8008'
const USER = `stranded${String(Date.now())}`
const PASSWORD = 'password'
const SECRETS = [
  'm.cross_signing.master',
  'm.cross_signing.self_signing',
  'm.cross_signing.user_signing',
  'm.megolm_backup.v1'
]

/**
 * What a reset cut short leaves on a real account (D271): an identity
 * published by a device gone since, no secret storage, no key backup.
 */
async function strandAccount(): Promise<void> {
  await registerUser(HOMESERVER, USER, PASSWORD)
  const client = createClient({ baseUrl: HOMESERVER })
  const login = await client.loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: USER },
    password: PASSWORD
  })
  const gone = createClient({
    baseUrl: HOMESERVER,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token
  })
  await gone.initRustCrypto({ useIndexedDB: false })
  await gone.getCrypto()?.bootstrapCrossSigning({
    setupNewCrossSigning: true,
    authUploadDeviceSigningKeys: async makeRequest => {
      try {
        await makeRequest(null)
      } catch (error) {
        const session = (error as { data?: { session?: string } }).data?.session
        if (!session) throw error
        await makeRequest({
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: USER },
          password: PASSWORD,
          session
        })
      }
    }
  })
  await gone.logout(true)
}

/** The account data of the user as the server holds it. */
async function readAccountData(
  user: ChatUser,
  type: string
): Promise<{ encrypted?: Record<string, unknown> } | null> {
  const client = user.chat.client
  return client.http
    .authedRequest<{ encrypted?: Record<string, unknown> }>(
      Method.Get,
      `/user/${encodeURIComponent(client.getUserId() ?? '')}/account_data/${type}`
    )
    .catch(() => null)
}

describe('the reset of a stranded identity on a real Synapse', () => {
  const users: ChatUser[] = []
  let recoveryKey = ''

  beforeAll(async () => {
    await strandAccount()
  }, 60_000)

  afterAll(async () => {
    // A verified device restores its backup in the background: let it end
    await new Promise(resolve => setTimeout(resolve, 2000))
    for (const user of users) user.chat.stop()
  })

  it('stores the new identity and the backup key in the secret storage, this device verified', async () => {
    // The proof takes a while, as the SSO popup of the app does: meanwhile
    // the sync brings the old identity, still the one the server publishes
    const stranded = await startUser(USER, {
      isNewDevice: true,
      proofDelayMs: 3000
    })
    users.push(stranded)

    const result = await stranded.app.encryption.resetIdentity('pointer')
    expect(result).toMatchObject({ ok: true, keySaved: false })
    recoveryKey = result.ok && !result.keySaved ? result.recoveryKey : ''

    const keyId = await stranded.chat.client.secretStorage.getDefaultKeyId()
    expect(keyId).toBeTruthy()
    for (const type of SECRETS) {
      const secret = await readAccountData(stranded, type)
      expect({ type, keys: Object.keys(secret?.encrypted ?? {}) }).toEqual({
        type,
        keys: [keyId]
      })
    }
    expect(await stranded.app.encryption.fetchDeviceSecurity()).toEqual({
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    })
  }, 120_000)

  it('verifies a later device with the typed key', async () => {
    const later = await startUser(USER, { isNewDevice: true })
    users.push(later)

    const result = await later.app.encryption.verifyDevice(
      recoveryKey,
      'keyboard'
    )

    expect(result).toEqual({ ok: true })
    expect(
      (await later.app.encryption.fetchDeviceSecurity()).isDeviceVerified
    ).toBe(true)
  }, 120_000)

  it('unlocks a later device with the key of the vault', async () => {
    const later = await startUser(USER, { isNewDevice: true })
    users.push(later)
    const unlockDevice = makeUnlockDevice({
      encryption: later.chat.encryption,
      recoveryVault: {
        fetchRecoveryKey: () => Promise.resolve(recoveryKey),
        saveRecoveryKey: () => Promise.resolve({ ok: true }),
        deleteRecoveryKey: () => Promise.resolve()
      },
      wait: () => Promise.resolve()
    })

    expect(await unlockDevice()).toEqual({ status: 'verified_from_vault' })
    expect(
      (await later.app.encryption.fetchDeviceSecurity()).isDeviceVerified
    ).toBe(true)
  }, 120_000)
})
