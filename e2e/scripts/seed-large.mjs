// The large account of the perf tests (tests/perf-large.e2e.ts): for the
// user `perf`, a space with 300 channels and, in one of them, 5 000 messages.
// Takes a few minutes; does nothing when the space is already there. Run it
// by hand (`node scripts/seed-large.mjs`) or with `SEED_LARGE=1 scripts/start.sh`.
// ponytail: the big room is not encrypted. A script cannot share its keys
// with the browser device that will read it; the search runs on decrypted
// text either way, so the cost of the index and the query is the same
const HOMESERVER = 'http://127.0.0.1:8008'
export const PERF_SPACE = 'Perf space'
export const PERF_ROOM = 'Perf 5000'
const ROOM_COUNT = 300
const MESSAGE_COUNT = 5000
const PARALLEL = 10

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

/** Runs `make(i)` for i in [0, count) with at most PARALLEL in flight. */
async function inBatches(count, make) {
  let next = 0
  const workers = Array.from({ length: PARALLEL }, async () => {
    while (next < count) {
      const i = next++
      await make(i)
    }
  })
  await Promise.all(workers)
}

const started = Date.now()
const perf = (
  await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'perf' },
    password: 'password'
  })
).access_token

await call(
  'PUT',
  '/_matrix/client/v3/user/%40perf%3Alocalhost/account_data/app.twake.chat.analytics_consent',
  perf,
  { granted: false }
)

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
  if (response.ok && (await response.json()).name === PERF_SPACE) {
    console.log('Large account: already there')
    process.exit(0)
  }
}

const space = (
  await call('POST', '/_matrix/client/v3/createRoom', perf, {
    name: PERF_SPACE,
    topic: `${String(ROOM_COUNT)} channels, for the perf budgets`,
    creation_content: { type: 'm.space' }
  })
).room_id

const addChild = async (name, topic) => {
  const id = (
    await call('POST', '/_matrix/client/v3/createRoom', perf, { name, topic })
  ).room_id
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(space)}/state/m.space.child/${room(id)}`,
    perf,
    { via: ['localhost'] }
  )
  return id
}

const bigRoom = await addChild(PERF_ROOM, `${String(MESSAGE_COUNT)} messages`)
await inBatches(ROOM_COUNT - 1, async i => {
  const id = await addChild(
    `Channel ${String(i + 1).padStart(3, '0')}`,
    'One of many'
  )
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(id)}/send/m.room.message/large${String(i)}`,
    perf,
    { msgtype: 'm.text', body: `Hello from channel ${String(i + 1)}` }
  )
})
console.log(
  `Large account: ${String(ROOM_COUNT)} rooms in ${String(Math.round((Date.now() - started) / 1000))} s`
)

// Every 100th message carries the word the search test looks for
await inBatches(MESSAGE_COUNT, i =>
  call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(bigRoom)}/send/m.room.message/large${String(i)}`,
    perf,
    {
      msgtype: 'm.text',
      body:
        i % 100 === 0
          ? `Message ${String(i + 1)}: the quarterly budget is attached`
          : `Message ${String(i + 1)} of the big room`
    }
  )
)
console.log(
  `Large account: seeded in ${String(Math.round((Date.now() - started) / 1000))} s`
)
