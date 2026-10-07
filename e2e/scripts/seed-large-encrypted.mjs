// The encrypted room of the perf tests (tests/perf-large.e2e.ts): for the
// user `perf`, a room of MESSAGE_COUNT encrypted messages in the perf space,
// sent by a device of its own (the Rust crypto of the SDK, in memory), which
// then sets the account up as the app does (DECISION.md D14): the recovery
// key reserved at ToM first, then cross-signing, secret storage and a key
// backup holding every session. The browser device of the test unlocks
// itself with that key and reads the room. Does nothing when the room and
// the key are there. Run after seed-large.mjs (the space must exist).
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
// A room whose sessions never reached the backup is unreadable for good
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

// A device with the Rust crypto, in memory: it is thrown away at the end,
// the key backup is what the browser device will read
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

// The key is reserved at ToM before anything is built (D14); an account set
// up already is joined with the key ToM keeps, as the app does
if (keyAtTom.ok) {
  recoveryKey = decodeRecoveryKey((await keyAtTom.json()).words)
  // The import checks the secrets against the public keys of the user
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
    // A first upload needs no proof of identity (MSC3967)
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
  // The room must be in the sync before the first encrypted send
  for (let waited = 0; !client.getRoom(encryptedRoomId); waited += 200) {
    if (waited > 30_000) throw new Error('The room did not sync')
    await new Promise(resolve => setTimeout(resolve, 200))
  }
}

// Every session of the room must reach the backup before the device goes.
// The SDK uploads when it learns of a key from the sync, not when this
// device makes one: the upload is asked for once everything is sent
let remaining = -1
client.on(CryptoEvent.KeyBackupSessionsRemaining, count => {
  remaining = count
})

// Every 100th message carries the word a search test may look for; the SDK
// sends one at a time, so this is as fast as it goes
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

/** The sessions of the encrypted room in the current backup, on the server. */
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

// A loop may have run and ended during the sends: only a zero after this
// request counts
remaining = -1
await crypto.checkKeyBackupAndEnable(true)
for (let waited = 0; remaining !== 0; waited += 500) {
  if (waited > BACKUP_WAIT_MS) {
    // No event at all: the loop had nothing left to send. The server says
    // whether the sessions of the room are there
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
// The seed device leaves: only the backup (and the browser devices) remain
await call('POST', '/_matrix/client/v3/logout', token, {})
process.exit(0)
