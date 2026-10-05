// Demo data of the e2e tests: a space that is also a channel, a channel with a
// thread, and a direct room. Does nothing when the data is already there.
const HOMESERVER = 'http://127.0.0.1:8008'
const SPACE = 'B2B Admin Panel'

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

const login = async user =>
  (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password: 'password'
    })
  ).access_token

const room = id => encodeURIComponent(id)

let sequence = 0
const send = (token, roomId, body, extra = {}) =>
  call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/seed${Date.now()}${sequence++}`,
    token,
    { msgtype: 'm.text', body, ...extra }
  )

async function roomName(token, roomId) {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.name`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  return response.ok ? (await response.json()).name : null
}

const alice = await login('alice')
const bob = await login('bob')

// No analytics in the e2e tests: both answered no (the consent bar would
// cover the screens); tests/analytics.e2e.ts clears it for itself
for (const [user, token] of [
  ['alice', alice],
  ['bob', bob]
]) {
  await call(
    'PUT',
    `/_matrix/client/v3/user/${encodeURIComponent(`@${user}:localhost`)}/account_data/app.twake.chat.analytics_consent`,
    token,
    { granted: false }
  )
}

const { joined_rooms: joined } = await call(
  'GET',
  '/_matrix/client/v3/joined_rooms',
  alice
)
for (const roomId of joined) {
  if ((await roomName(alice, roomId)) === SPACE) {
    console.log('Demo data: already there')
    process.exit(0)
  }
}

const space = (
  await call('POST', '/_matrix/client/v3/createRoom', alice, {
    name: SPACE,
    topic: 'Space for the B2B admin team: share places, photos, and ideas.',
    creation_content: { type: 'm.space' },
    invite: ['@bob:localhost']
  })
).room_id
await call('POST', `/_matrix/client/v3/join/${room(space)}`, bob, {})
await send(alice, space, 'Welcome to the B2B Admin Panel!')
await send(bob, space, 'how about we organize a quick chat meeting')

const project = (
  await call('POST', '/_matrix/client/v3/createRoom', alice, {
    name: 'Child project 1',
    topic: 'Everything about project 1',
    invite: ['@bob:localhost']
  })
).room_id
await call(
  'PUT',
  `/_matrix/client/v3/rooms/${room(space)}/state/m.space.child/${room(project)}`,
  alice,
  { via: ['localhost'] }
)
await call('POST', `/_matrix/client/v3/join/${room(project)}`, bob, {})
await send(
  alice,
  project,
  "I'm curious about the progress of quantum computing. I heard that Google and IBM have achieved quantum supremacy."
)
const root = (await send(bob, project, 'Release plan for the quantum module'))
  .event_id
const inThread = { 'm.relates_to': { rel_type: 'm.thread', event_id: root } }
await send(
  alice,
  project,
  'Looks good, see https://twake.app for the roadmap',
  inThread
)
await send(bob, project, 'Thanks, shipping Friday', inThread)
await send(alice, project, 'Anyone has the budget file?')

const direct = (
  await call('POST', '/_matrix/client/v3/createRoom', bob, {
    is_direct: true,
    invite: ['@alice:localhost'],
    preset: 'trusted_private_chat'
  })
).room_id
await call('POST', `/_matrix/client/v3/join/${room(direct)}`, alice, {})
await send(bob, direct, 'Hi Alice, do you have a minute?')
// The invitee marks the room as direct on their side
await call(
  'PUT',
  '/_matrix/client/v3/user/%40alice%3Alocalhost/account_data/m.direct',
  alice,
  { '@bob:localhost': [direct] }
)
console.log('Demo data: seeded')
