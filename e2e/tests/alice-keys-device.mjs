// Another device of alice with encryption keys, in a process of its own: a
// bare Matrix client with the Rust crypto (the SDK of the app) that publishes
// its keys. Prints KEYS once they are on the server, then stays up until
// killed. Usage: node tests/alice-keys-device.mjs <device name>. Unlike alice-other-device.mjs it asks nothing of the browser.
import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const login = await (
  await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'alice' },
      password: 'password',
      initial_device_display_name: process.argv[2] ?? 'E2E laptop'
    })
  })
).json()
const client = createClient({
  baseUrl: homeserverUrl,
  userId: login.user_id,
  deviceId: login.device_id,
  accessToken: login.access_token
})

try {
  await client.initRustCrypto({ useIndexedDB: false })
  const synced = new Promise(resolve => {
    client.once(ClientEvent.Sync, resolve)
  })
  await client.startClient()
  await synced
  console.log(`KEYS ${login.device_id}`)
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}
