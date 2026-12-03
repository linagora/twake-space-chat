// Bob signs in on a new device and resets his cross-signing: his identity is
// a new one, as after a new sign-in. Prints DONE once the homeserver
// publishes the new master key, FAILED and the reason otherwise.
// Usage: node tests/bob-new-identity.mjs
import { createClient } from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const post = async (path, token, body) =>
  (
    await fetch(homeserverUrl + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token && { authorization: `Bearer ${token}` })
      },
      body: JSON.stringify(body)
    })
  ).json()

try {
  const login = await post('/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'bob' },
    password: 'password',
    initial_device_display_name: 'E2E bob new identity'
  })
  if (!login.access_token) throw new Error(JSON.stringify(login))
  const client = createClient({
    baseUrl: homeserverUrl,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token
  })
  await client.initRustCrypto({ useIndexedDB: false })
  await client.startClient({ initialSyncLimit: 0 })
  await client.getCrypto().bootstrapCrossSigning({
    setupNewCrossSigning: true,
    authUploadDeviceSigningKeys: async makeRequest => {
      try {
        await makeRequest(null)
      } catch (error) {
        const session = error?.data?.session
        if (!session) throw error
        await makeRequest({
          type: 'm.login.password',
          identifier: { type: 'm.id.user', user: 'bob' },
          password: 'password',
          session
        })
      }
    }
  })
  client.stopClient()
  console.log('DONE')
  process.exit(0)
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}
