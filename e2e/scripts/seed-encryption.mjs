// Sets the encryption of the demo users up, as the first device of the app
// does (DECISION.md D14): the recovery key reserved at ToM first, then
// cross-signing, secret storage and a key backup, from a device of its own
// that is logged out at the end. Every browser device of the suite is then a
// later device, which unlocks itself with the key ToM keeps. The very first
// device of an account is covered by the integration tests of the vault and
// by the unlock test run alone; two browsers racing to be that first device
// is not what a user does, and left half-built accounts behind in the suite.
// Does nothing for a user whose key is at ToM already.
import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const HOMESERVER = 'http://127.0.0.1:8008'
const TOM = 'http://127.0.0.1:3001'
const USERS = ['alice', 'bob', 'dana', 'erin']

async function call(method, path, token, body) {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body && JSON.stringify(body)
  })
  const json = await response.json()
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

async function setUp(user) {
  const login = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password',
    initial_device_display_name: 'Encryption seed'
  })
  const token = login.access_token
  const tomHeaders = {
    'content-type': 'application/json',
    authorization: `Bearer ${token}`
  }
  const keyAtTom = await fetch(`${TOM}/_twake/recoveryWords`, {
    headers: tomHeaders
  })
  if (keyAtTom.ok) {
    console.log(`Encryption of ${user}: already set up`)
    await call('POST', '/_matrix/client/v3/logout', token, {})
    return
  }

  let recoveryKey = null
  const client = createClient({
    baseUrl: HOMESERVER,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: token,
    cryptoCallbacks: {
      getSecretStorageKey: ({ keys }) =>
        Promise.resolve(recoveryKey && [Object.keys(keys)[0], recoveryKey])
    }
  })
  await client.initRustCrypto({ useIndexedDB: false })
  const synced = new Promise(resolve => {
    client.once(ClientEvent.Sync, resolve)
  })
  await client.startClient({ initialSyncLimit: 1 })
  await synced
  const crypto = client.getCrypto()

  const generated = await crypto.createRecoveryKeyFromPassphrase()
  recoveryKey = generated.privateKey
  const reserved = await fetch(`${TOM}/_twake/recoveryWords`, {
    method: 'POST',
    headers: tomHeaders,
    body: JSON.stringify({ words: generated.encodedPrivateKey })
  })
  if (!reserved.ok) throw new Error(`ToM refused the key: ${reserved.status}`)
  await crypto.bootstrapCrossSigning({
    setupNewCrossSigning: true,
    // A first upload needs no proof of identity (MSC3967)
    authUploadDeviceSigningKeys: makeRequest => makeRequest(null)
  })
  await crypto.bootstrapSecretStorage({
    createSecretStorageKey: () => Promise.resolve(generated),
    setupNewSecretStorage: true,
    setupNewKeyBackup: true
  })
  client.stopClient()
  await call('POST', '/_matrix/client/v3/logout', token, {})
  console.log(`Encryption of ${user}: set up, key at ToM`)
}

for (const user of USERS) await setUp(user)
process.exit(0)
