// Seeds old two-person rooms (six cases, eight fresh users) on the e2e Synapse only (127.0.0.1:8008),
// never a real server, for synapse-module/migrate-direct.mjs. Prints the users.
// Run: e2e/scripts/start.sh first, then node e2e/scripts/seed-old-groups.mjs
const HOMESERVER = 'http://127.0.0.1:8008'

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

const enc = encodeURIComponent
const login = async (user, password) =>
  (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password
    })
  ).access_token

const admin = await login('tomadmin', 'tomadmin-password')
const run = Date.now().toString(36)
const tokens = {}
for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const name = `old${run}x${n}`
  await call(
    'PUT',
    `/_synapse/admin/v2/users/${enc(`@${name}:localhost`)}`,
    admin,
    {
      password: 'password'
    }
  )
  tokens[n] = await login(name, 'password')
}
const id = n => `@old${run}x${n}:localhost`

let seq = 0
const talk = async (n, roomId, count, type = 'm.room.message') => {
  for (let i = 0; i < count; i++) {
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${enc(roomId)}/send/${type}/old${run}${seq++}`,
      tokens[n],
      type === 'm.room.message'
        ? { msgtype: 'm.text', body: `message ${i}` }
        : { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: `x${i}` }
    )
  }
}

// A room made by `from`, joined by `to`
async function room(from, to, extra = {}, count = 0, type) {
  const { room_id: roomId } = await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    tokens[from],
    { preset: 'private_chat', invite: [id(to)], ...extra }
  )
  await call('POST', `/_matrix/client/v3/join/${enc(roomId)}`, tokens[to], {})
  if (count) await talk(from, roomId, count, type)
  return roomId
}

const out = {}
// 1. class A: the invitation was a direct one, m.direct never got it
out.A = await room(1, 2, { is_direct: true }, 3)
// 2. class B with messages, and an empty real direct message of the same pair
out.B = await room(3, 4, {}, 4)
out.emptyDm = await room(3, 4, { is_direct: true })
for (const [self, other] of [
  [3, 4],
  [4, 3]
]) {
  await call(
    'PUT',
    `/_matrix/client/v3/user/${enc(id(self))}/account_data/m.direct`,
    tokens[self],
    { [id(other)]: [out.emptyDm] }
  )
}
// 3. a named group of two
out.named = await room(1, 3, { name: 'Project X' }, 2)
// 4. three members
const three = await room(5, 6, {}, 2)
await call('POST', `/_matrix/client/v3/rooms/${enc(three)}/invite`, tokens[5], {
  user_id: id(7)
})
await call('POST', `/_matrix/client/v3/join/${enc(three)}`, tokens[7], {})
out.three = three
// 5. a pair with two old rooms (5 and 12 messages)
out.pairSmall = await room(1, 4, {}, 5)
out.pairBig = await room(1, 4, {}, 12)
// 6. encrypted, only the state event
out.encrypted = await room(
  7,
  8,
  {
    initial_state: [
      {
        type: 'm.room.encryption',
        state_key: '',
        content: { algorithm: 'm.megolm.v1.aes-sha2' }
      }
    ]
  },
  3,
  'm.room.encrypted'
)
console.info(
  JSON.stringify(
    { run, users: [1, 2, 3, 4, 5, 6, 7, 8].map(id), rooms: out },
    null,
    1
  )
)
