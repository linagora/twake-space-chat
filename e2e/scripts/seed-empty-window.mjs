// The room of the perf test tests/perf-room-open.e2e.ts: for the user `perf`,
// one message then STATE_COUNT topic changes, so that the sync window holds
// no message (D-room-open). Does nothing when the room is there. Run after
// seed-large.mjs (the account must exist).
const HOMESERVER = 'http://127.0.0.1:8008'
export const EMPTY_WINDOW_ROOM = 'Perf empty window'
const STATE_COUNT = 30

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

const room = id => encodeURIComponent(id)

const perf = (
  await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'perf' },
    password: 'password'
  })
).access_token

const { joined_rooms: joined } = await call(
  'GET',
  '/_matrix/client/v3/joined_rooms',
  perf
)
for (const roomId of joined) {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.name`,
    { headers: { authorization: `Bearer ${perf}` } }
  )
  if (response.ok && (await response.json()).name === EMPTY_WINDOW_ROOM) {
    console.log('Empty window room: already there')
    process.exit(0)
  }
}

const roomId = (
  await call('POST', '/_matrix/client/v3/createRoom', perf, {
    name: EMPTY_WINDOW_ROOM
  })
).room_id
await call(
  'PUT',
  `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/empty0`,
  perf,
  { msgtype: 'm.text', body: 'The only message, under 30 topic changes' }
)
for (let i = 0; i < STATE_COUNT; i += 1) {
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.topic`,
    perf,
    { topic: `Topic ${String(i + 1)}` }
  )
}
console.log(
  `Empty window room: ${String(STATE_COUNT)} topics after one message`
)
