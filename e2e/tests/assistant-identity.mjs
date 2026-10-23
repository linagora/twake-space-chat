// Gives a new account what an assistant of the harness has: a cross-signing
// identity and a device it signed, which stays signed in. Prints the answer
// of the harness for it, { userId, deviceId, masterKey }, as one JSON line;
// FAILED and the reason otherwise.
// Usage: node tests/assistant-identity.mjs
import { createHmac } from 'node:crypto'

import { createClient } from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const user = `assistant${Date.now()}`
const password = 'password'

async function call(method, path, token, body) {
  const response = await fetch(homeserverUrl + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body && JSON.stringify(body)
  })
  return { ok: response.ok, json: await response.json().catch(() => ({})) }
}

try {
  const registerPath = '/_synapse/admin/v1/register'
  const { nonce } = (await call('GET', registerPath)).json
  const mac = createHmac('sha1', 'e2e-registration-secret')
    .update([nonce, user, password, 'notadmin'].join('\0'))
    .digest('hex')
  await call('POST', registerPath, null, {
    nonce,
    username: user,
    password,
    admin: false,
    mac
  })
  const login = (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password,
      initial_device_display_name: 'Assistant device'
    })
  ).json
  const token = login.access_token
  if (!token) throw new Error(JSON.stringify(login))
  const userId = login.user_id
  const deviceId = login.device_id

  const client = createClient({
    baseUrl: homeserverUrl,
    userId,
    deviceId,
    accessToken: token
  })
  await client.initRustCrypto({ useIndexedDB: false })
  // The sync sends the keys of the device up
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
          identifier: { type: 'm.id.user', user },
          password,
          session
        })
      }
    }
  })

  // Ready once the homeserver publishes the master key and the device signed
  // by the identity
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const { json } = await call(
      'POST',
      '/_matrix/client/v3/keys/query',
      token,
      {
        device_keys: { [userId]: [] }
      }
    )
    const masterKey = Object.values(json.master_keys?.[userId]?.keys ?? {})[0]
    const signatures = json.device_keys?.[userId]?.[deviceId]?.signatures
    if (masterKey && Object.keys(signatures?.[userId] ?? {}).length > 1) {
      client.stopClient()
      console.log(JSON.stringify({ userId, deviceId, masterKey }))
      process.exit(0)
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('the keys of the device were never published')
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}
