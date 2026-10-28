// A verified device of alice, in a process of its own: it signs itself with
// the recovery key ToM keeps, as the app does, then prints `INCOMING` when
// another device asks every device of alice to verify it. The SDK asks only
// the devices the identity signed: an unsigned one would never hear of it.
// Prints READY once signed, then stays up until killed.
// Usage: node tests/alice-verified-device.mjs
import {
  CryptoEvent,
  decodeRecoveryKey
} from '../../node_modules/matrix-js-sdk/lib/crypto-api/index.js'
import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const tomUrl = 'http://127.0.0.1:3001'
try {
  const login = await (
    await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: 'alice' },
        password: 'password',
        initial_device_display_name: 'E2E laptop'
      })
    })
  ).json()
  const { words } = await (
    await fetch(`${tomUrl}/_twake/recoveryWords`, {
      headers: { authorization: `Bearer ${login.access_token}` }
    })
  ).json()
  const recoveryKey = decodeRecoveryKey(words)
  const client = createClient({
    baseUrl: homeserverUrl,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token,
    cryptoCallbacks: {
      getSecretStorageKey: ({ keys }) =>
        Promise.resolve([Object.keys(keys)[0], recoveryKey])
    }
  })
  await client.initRustCrypto({ useIndexedDB: false })
  client.on(CryptoEvent.VerificationRequestReceived, request => {
    console.log(`INCOMING ${String(request.otherDeviceId)}`)
  })
  const synced = new Promise(resolve => {
    client.once(ClientEvent.Sync, resolve)
  })
  await client.startClient()
  await synced
  const crypto = client.getCrypto()
  await crypto.userHasCrossSigningKeys(login.user_id, true)
  await crypto.bootstrapCrossSigning({})
  await crypto.crossSignDevice(login.device_id)
  console.log('READY')
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}
