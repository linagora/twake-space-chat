import { createHmac } from 'node:crypto'

import { createClient } from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const user = 'stranded'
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
      initial_device_display_name: 'Gone device'
    })
  ).json
  const token = login.access_token
  if (!token) throw new Error(JSON.stringify(login))

  for (;;) {
    const backup = await call(
      'GET',
      '/_matrix/client/v3/room_keys/version',
      token
    )
    if (!backup.ok) break
    const deleted = await call(
      'DELETE',
      `/_matrix/client/v3/room_keys/version/${backup.json.version}`,
      token
    )
    if (!deleted.ok) throw new Error(JSON.stringify(deleted.json))
  }
  for (const type of [
    'm.secret_storage.default_key',
    'm.cross_signing.master',
    'm.cross_signing.self_signing',
    'm.cross_signing.user_signing',
    'm.megolm_backup.v1'
  ]) {
    await call(
      'PUT',
      `/_matrix/client/v3/user/${encodeURIComponent(login.user_id)}/account_data/${type}`,
      token,
      {}
    )
  }

  const client = createClient({
    baseUrl: homeserverUrl,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: token
  })
  await client.initRustCrypto({ useIndexedDB: false })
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
  await call('POST', '/_matrix/client/v3/logout', token)
  console.log('READY')
  process.exit(0)
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}
