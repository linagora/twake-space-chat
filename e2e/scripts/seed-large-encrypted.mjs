import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'
import {
  CryptoEvent,
  decodeRecoveryKey
} from '../../node_modules/matrix-js-sdk/lib/crypto-api/index.js'

const HOMESERVER = 'http://127.0.0.1:8008'
const TOM = 'http://127.0.0.1:3001'
const PERF_SPACE = 'Perf space'
export const PERF_ENCRYPTED_ROOM = 'Perf 5000 encrypted'
const MESSAGE_COUNT = 5000
const BACKUP_WAIT_MS = 180_000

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

const started = Date.now()
const login = await call('POST', '/_matrix/client/v3/login', null, {
  type: 'm.login.password',
  identifier: { type: 'm.id.user', user: 'perf' },
  password: 'password',
  initial_device_display_name: 'Perf seed'
})
const token = login.access_token
const tomHeaders = {
  'content-type': 'application/json',
  authorization: `Bearer ${token}`
}

const { joined_rooms: joined } = await call(
  'GET',
  '/_matrix/client/v3/joined_rooms',
  token
)
let spaceId = null
let encryptedRoomId = null
for (const roomId of joined) {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.name`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  if (!response.ok) continue
  const { name } = await response.json()
  if (name === PERF_SPACE) spaceId = roomId
  if (name === PERF_ENCRYPTED_ROOM) encryptedRoomId = roomId
}
if (!spaceId) {
  console.error('Encrypted room: run seed-large.mjs first (no perf space)')
  process.exit(1)
}
const keyAtTom = await fetch(`${TOM}/_twake/recoveryWords`, {
  headers: tomHeaders
})
const backedUp =
  (
    await fetch(`${HOMESERVER}/_matrix/client/v3/room_keys/version`, {
      headers: { authorization: `Bearer ${token}` }
    })
      .then(response => (response.ok ? response.json() : null))
      .catch(() => null)
  )?.count ?? 0
if (encryptedRoomId && keyAtTom.ok && backedUp > 0) {
  console.log('Encrypted room: already there')
  await call('POST', '/_matrix/client/v3/logout', token, {})
  process.exit(0)
}
if (encryptedRoomId) {
  console.log('Encrypted room: there, but no session backed up: made again')
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(encryptedRoomId)}/leave`,
    token,
    {}
  )
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(encryptedRoomId)}/forget`,
    token,
    {}
  )
  encryptedRoomId = null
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

if (keyAtTom.ok) {
  recoveryKey = decodeRecoveryKey((await keyAtTom.json()).words)
  await crypto.userHasCrossSigningKeys(login.user_id, true)
  await crypto.bootstrapCrossSigning({})
  await crypto.loadSessionBackupPrivateKeyFromSecretStorage()
  await crypto.checkKeyBackupAndEnable()
} else {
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
    authUploadDeviceSigningKeys: makeRequest => makeRequest(null)
  })
  await crypto.bootstrapSecretStorage({
    createSecretStorageKey: () => Promise.resolve(generated),
    setupNewSecretStorage: true,
    setupNewKeyBackup: true
  })
  console.log(
    `Encrypted room: account set up, key at ToM, in ${String(Math.round((Date.now() - started) / 1000))} s`
  )
}

if (!encryptedRoomId) {
  encryptedRoomId = (
    await client.createRoom({
      name: PERF_ENCRYPTED_ROOM,
      topic: `${String(MESSAGE_COUNT)} encrypted messages`,
      initial_state: [
        {
          type: 'm.room.encryption',
          state_key: '',
          content: { algorithm: 'm.megolm.v1.aes-sha2' }
        }
      ]
    })
  ).room_id
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(spaceId)}/state/m.space.child/${encodeURIComponent(encryptedRoomId)}`,
    token,
    { via: ['localhost'] }
  )
  for (let waited = 0; !client.getRoom(encryptedRoomId); waited += 200) {
    if (waited > 30_000) throw new Error('The room did not sync')
    await new Promise(resolve => setTimeout(resolve, 200))
  }
}

let remaining = -1
client.on(CryptoEvent.KeyBackupSessionsRemaining, count => {
  remaining = count
})

for (let i = 0; i < MESSAGE_COUNT; i += 1) {
  await client.sendTextMessage(
    encryptedRoomId,
    i % 100 === 0
      ? `Encrypted message ${String(i + 1)}: the quarterly budget is attached`
      : `Encrypted message ${String(i + 1)} of the big room`
  )
  if ((i + 1) % 1000 === 0) {
    console.log(
      `Encrypted room: ${String(i + 1)} messages in ${String(Math.round((Date.now() - started) / 1000))} s`
    )
  }
}

async function backedUpSessions() {
  const { version } = await call(
    'GET',
    '/_matrix/client/v3/room_keys/version',
    token
  )
  const keys = await call(
    'GET',
    `/_matrix/client/v3/room_keys/keys/${encodeURIComponent(encryptedRoomId)}?version=${encodeURIComponent(version)}`,
    token
  )
  return Object.keys(keys.sessions ?? {}).length
}

remaining = -1
await crypto.checkKeyBackupAndEnable(true)
for (let waited = 0; remaining !== 0; waited += 500) {
  if (waited > BACKUP_WAIT_MS) {
    if (remaining === -1 && (await backedUpSessions()) > 0) break
    console.error(`Encrypted room: ${String(remaining)} sessions not backed up`)
    process.exit(1)
  }
  await new Promise(resolve => setTimeout(resolve, 500))
}
console.log(
  `Encrypted room: ${String(MESSAGE_COUNT)} messages, every session backed up, in ${String(Math.round((Date.now() - started) / 1000))} s`
)
client.stopClient()
await call('POST', '/_matrix/client/v3/logout', token, {})
process.exit(0)
