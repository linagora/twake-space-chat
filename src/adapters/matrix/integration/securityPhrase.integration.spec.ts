// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
//
// Report from ng (2026-12-04): « I cannot use the recovery key to verify the
// device », on accounts set up by Element. Element lets the user choose a
// Security Phrase: the secret storage key is derived from it (Matrix spec,
// client-server API, Secret storage › Deriving keys from passphrases,
// `m.pbkdf2` in the `passphrase` of `m.secret_storage.key.<id>`). What that
// user types is the phrase.
import { createClient, type MatrixClient } from 'matrix-js-sdk'

import { startUser, type ChatUser } from './chatUsers'

const HOMESERVER = 'http://127.0.0.1:8008'
const PASSWORD = 'password'
const USER = `erin${String(Date.now())}`
// As a person types it, spaces included
const PHRASE = 'correct horse battery staple twake'

interface ElementSetUp {
  client: MatrixClient
  /** The recovery key Element shows beside the phrase. */
  recoveryKey: string
}

/** A first device of the account, set up by Element with a Security Phrase. */
async function setUpWithElement(): Promise<ElementSetUp> {
  const owner = await startUser(USER)
  owner.chat.stop()
  const login = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: USER },
    password: PASSWORD
  })
  const cachedKeys = new Map<string, Uint8Array<ArrayBuffer>>()
  const client = createClient({
    baseUrl: HOMESERVER,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token,
    cryptoCallbacks: {
      cacheSecretStorageKey: (keyId, _info, key) => {
        cachedKeys.set(keyId, key)
      },
      getSecretStorageKey: ({ keys }) => {
        const keyId = Object.keys(keys).find(id => cachedKeys.has(id))
        const key = keyId ? cachedKeys.get(keyId) : undefined
        return Promise.resolve(keyId && key ? [keyId, key] : null)
      }
    }
  })
  await client.initRustCrypto({ useIndexedDB: false })
  const crypto = client.getCrypto()
  if (!crypto) throw new Error('No crypto on the Element device')
  const generated = await crypto.createRecoveryKeyFromPassphrase(PHRASE)
  await crypto.bootstrapCrossSigning({
    authUploadDeviceSigningKeys: async makeRequest => {
      await makeRequest({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: USER },
        password: PASSWORD
      })
    }
  })
  await crypto.bootstrapSecretStorage({
    createSecretStorageKey: () => Promise.resolve(generated),
    setupNewSecretStorage: true,
    setupNewKeyBackup: true
  })
  // What the spec says Element leaves: the key description carries how to
  // derive the key from the phrase
  const keyId = await client.secretStorage.getDefaultKeyId()
  const description = keyId ? await client.secretStorage.getKey(keyId) : null
  expect(description?.[1].passphrase).toMatchObject({ algorithm: 'm.pbkdf2' })
  if (!generated.encodedPrivateKey) throw new Error('No recovery key')
  return { client, recoveryKey: generated.encodedPrivateKey }
}

describe('an account whose secret storage key comes from a Security Phrase', () => {
  let element: ElementSetUp
  const devices: ChatUser[] = []

  beforeAll(async () => {
    element = await setUpWithElement()
  }, 60_000)

  afterAll(() => {
    element.client.stopClient()
    for (const device of devices) device.chat.stop()
  })

  async function signInNewDevice(): Promise<ChatUser> {
    const device = await startUser(USER, { isNewDevice: true })
    devices.push(device)
    return device
  }

  it('verifies a new device with the phrase', async () => {
    const device = await signInNewDevice()
    expect(await device.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: false,
      hasSecretStorage: true
    })

    const verified = await device.app.encryption.verifyDevice(
      PHRASE,
      'keyboard'
    )

    expect(verified).toEqual({ ok: true })
    expect(await device.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: true,
      hasKeyBackup: true
    })
  }, 60_000)

  it('refuses a wrong phrase as a wrong key', async () => {
    const device = await signInNewDevice()

    const verified = await device.app.encryption.verifyDevice(
      'correct horse battery staple twak',
      'keyboard'
    )

    expect(verified).toEqual({ ok: false, error: 'invalid_key' })
    expect(await device.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: false
    })
  }, 60_000)

  it('still verifies a new device with the recovery key of the account', async () => {
    const device = await signInNewDevice()

    const verified = await device.app.encryption.verifyDevice(
      element.recoveryKey,
      'keyboard'
    )

    expect(verified).toEqual({ ok: true })
    expect(await device.app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: true
    })
  }, 60_000)
})
