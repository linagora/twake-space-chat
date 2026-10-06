// What ToM will do for the assistant of a user (DECISION.md D27), done here
// for the demo bot: gives @hermes_demo a cross-signing identity and signs
// the device of Hermes (HERMESDEMO) with it, then writes what ToM answers to
// `POST /_twake/v1/bots/me` into <dir>/bot.json: { userId, deviceId,
// masterKey }. The e2e tests serve that file as the answer of ToM. Waits for
// Hermes to publish the keys of its device (E2EE on). Does nothing when
// bot.json is there. Usage: node scripts/hermes-identity.mjs <hermes data dir>
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  ClientEvent,
  createClient,
  Method
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const [dir] = process.argv.slice(2)
if (!dir) throw new Error('Usage: hermes-identity.mjs <dir>')
const HOMESERVER = 'http://127.0.0.1:8008'
const BOT_DEVICE = 'HERMESDEMO'
const DEVICE_WAIT_MS = 180_000
const out = join(dir, 'bot.json')
if (existsSync(out)) {
  process.stdout.write('Hermes identity: already there\n')
  process.exit(0)
}

const login = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'hermes_demo' },
    password: 'hermes-demo-password',
    initial_device_display_name: 'Hermes identity (e2e)'
  })
}).then(r => r.json())
const client = createClient({
  baseUrl: HOMESERVER,
  userId: login.user_id,
  deviceId: login.device_id,
  accessToken: login.access_token
})
await client.initRustCrypto({ useIndexedDB: false })
const synced = new Promise(resolve => {
  client.once(ClientEvent.Sync, resolve)
})
await client.startClient({ initialSyncLimit: 1 })
await synced
const crypto = client.getCrypto()

// The identity of the bot, once: a first upload needs no proof (MSC3967)
if (!(await crypto.userHasCrossSigningKeys(login.user_id, true))) {
  await crypto.bootstrapCrossSigning({
    setupNewCrossSigning: true,
    authUploadDeviceSigningKeys: makeRequest => makeRequest(null)
  })
}

// Hermes publishes the keys of its device once started with E2EE
const deadline = Date.now() + DEVICE_WAIT_MS
for (;;) {
  const devices = await crypto.getUserDeviceInfo([login.user_id], true)
  if (devices.get(login.user_id)?.has(BOT_DEVICE)) break
  if (Date.now() > deadline) {
    throw new Error(`Hermes device ${BOT_DEVICE} published no keys`)
  }
  await new Promise(resolve => setTimeout(resolve, 2000))
}
// Signed with the identity made above, as ToM will sign the device it gives
await crypto.setDeviceVerified(login.user_id, BOT_DEVICE, true)

const keys = await client.http.authedRequest(
  Method.Post,
  '/keys/query',
  undefined,
  { device_keys: { [login.user_id]: [] } }
)
const masterKey = Object.values(
  keys.master_keys?.[login.user_id]?.keys ?? {}
)[0]
if (!masterKey) throw new Error('No master key published')
writeFileSync(
  out,
  JSON.stringify(
    { userId: login.user_id, deviceId: BOT_DEVICE, masterKey },
    null,
    2
  )
)
client.stopClient()
await fetch(`${HOMESERVER}/_matrix/client/v3/logout`, {
  method: 'POST',
  headers: { authorization: `Bearer ${login.access_token}` }
})
process.stdout.write(`Hermes identity: ${BOT_DEVICE} signed, ${out} written\n`)
process.exit(0)
