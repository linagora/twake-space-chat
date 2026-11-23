/* eslint-disable no-console -- a script run by hand reports on the console */
// What the perf bench adds to the e2e stack (after SEED_LARGE=1 start.sh and
// seed-empty-window.mjs), for the account `perf`:
//  - LOAD_USERS accounts `load000`… (password « password »), all members of
//    LOAD_ROOMS public rooms « Load room N » that `perf` joins too: the rooms
//    load.mjs writes in, so that the page under measure receives the traffic;
//  - a direct room with « Load User 1 » and « Perf write A…D », where the
//    scenarios write;
//  - « Perf media »: 40 photos, 6 videos, 6 files, a thread of 30 replies, a
//    poll and a pin, in the clear (the media served by the service worker).
// Does nothing for what is already there.
//   node scripts/perf-bench/seed.mjs            # seed
//   node scripts/perf-bench/seed.mjs --clean    # `perf` leaves what it added
import { readFileSync } from 'node:fs'

import {
  HOMESERVER,
  LOAD_ROOMS,
  LOAD_USERS,
  MEDIA_ROOM,
  WRITE_ROOMS,
  call,
  inBatches,
  loadRoomName,
  loadUser,
  login,
  room,
  roomsByName
} from './matrix.mjs'

const fixture = name =>
  readFileSync(new URL(`../../e2e/fixtures/${name}`, import.meta.url))

call.retry = true
const perf = await login('perf')
const perfRooms = await roomsByName(perf)

if (process.argv.includes('--clean')) {
  for (const [name, roomId] of perfRooms) {
    if (
      name !== MEDIA_ROOM &&
      !WRITE_ROOMS.includes(name) &&
      !name.startsWith('Load room ')
    )
      continue
    await call(
      'POST',
      `/_matrix/client/v3/rooms/${room(roomId)}/leave`,
      perf,
      {}
    )
    await call(
      'POST',
      `/_matrix/client/v3/rooms/${room(roomId)}/forget`,
      perf,
      {}
    )
    console.log(`perf left ${name}`)
  }
  process.exit(0)
}

// The consent bar of the analytics would cover the screens: answered no
await call(
  'PUT',
  `/_matrix/client/v3/user/${encodeURIComponent('@perf:localhost')}/account_data/app.twake.chat.analytics_consent`,
  perf,
  { granted: false }
)

const admin = await login('tomadmin', 'tomadmin-password')
await inBatches(LOAD_USERS, i =>
  call('PUT', `/_synapse/admin/v2/users/@${loadUser(i)}:localhost`, admin, {
    password: 'password',
    admin: false,
    logout_devices: false,
    displayname: `Load User ${i}`
  })
)
const tokens = []
await inBatches(LOAD_USERS, async i => {
  tokens[i] = await login(loadUser(i))
})
console.log(`${LOAD_USERS} load accounts`)

const owner = tokens[0]
const ownerRooms = await roomsByName(owner)
for (let i = 0; i < LOAD_ROOMS; i += 1) {
  const name = loadRoomName(i)
  const roomId =
    ownerRooms.get(name) ??
    (
      await call('POST', '/_matrix/client/v3/createRoom', owner, {
        name,
        preset: 'public_chat'
      })
    ).room_id
  const { joined } = await call(
    'GET',
    `/_matrix/client/v3/rooms/${room(roomId)}/joined_members`,
    owner
  )
  await inBatches(LOAD_USERS, async u => {
    if (!joined[`@${loadUser(u)}:localhost`])
      await call(
        'POST',
        `/_matrix/client/v3/join/${room(roomId)}`,
        tokens[u],
        {}
      )
  })
  if (!joined['@perf:localhost'])
    await call('POST', `/_matrix/client/v3/join/${room(roomId)}`, perf, {})
  // A picture each, for the first avatar image of the room list
  const avatar = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.avatar`,
    { headers: { authorization: `Bearer ${owner}` } }
  )
  if (!avatar.ok) {
    const { content_uri: url } = await call(
      'POST',
      '/_matrix/media/v3/upload?filename=avatar.png',
      owner,
      fixture('photo.png'),
      'image/png'
    )
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.avatar`,
      owner,
      { url }
    )
  }
  console.log(`${name}: ${LOAD_USERS} members and perf`)
}

// Where the scenarios write (send, edit, react, upload): `perf` owns it, in
// the clear, load000 in it so that a message can be read by someone
for (const name of WRITE_ROOMS) {
  if (perfRooms.has(name)) continue
  const { room_id: roomId } = await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    perf,
    {
      name,
      preset: 'private_chat',
      invite: ['@load000:localhost']
    }
  )
  await call('POST', `/_matrix/client/v3/join/${room(roomId)}`, owner, {})
  for (let i = 0; i < 40; i += 1)
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/write${Date.now()}x${i}`,
      i % 2 ? perf : owner,
      {
        msgtype: 'm.text',
        body: `Seed message ${i} of ${name}`
      }
    )
  console.log(name)
}

// A direct room: load001 writes to `perf`, who has it in m.direct
const directs = await fetch(
  `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent('@perf:localhost')}/account_data/m.direct`,
  { headers: { authorization: `Bearer ${perf}` } }
).then(response => (response.ok ? response.json() : {}))
if (!directs['@load001:localhost']) {
  const { room_id: roomId } = await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    tokens[1],
    {
      preset: 'trusted_private_chat',
      is_direct: true,
      invite: ['@perf:localhost']
    }
  )
  await call('POST', `/_matrix/client/v3/join/${room(roomId)}`, perf, {})
  for (let i = 0; i < 30; i += 1)
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/dm${Date.now()}x${i}`,
      tokens[1],
      {
        msgtype: 'm.text',
        body: `Direct message ${i}`
      }
    )
  await call(
    'PUT',
    `/_matrix/client/v3/user/${encodeURIComponent('@perf:localhost')}/account_data/m.direct`,
    perf,
    { ...directs, '@load001:localhost': [roomId] }
  )
  console.log('Direct room with Load User 1')
}

if (!perfRooms.has(MEDIA_ROOM)) {
  const { room_id: roomId } = await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    owner,
    {
      name: MEDIA_ROOM,
      preset: 'private_chat',
      invite: ['@perf:localhost'],
      power_level_content_override: { users_default: 50 }
    }
  )
  await call('POST', `/_matrix/client/v3/join/${room(roomId)}`, perf, {})
  let sequence = 0
  const send = (type, content) =>
    call(
      'PUT',
      `/_matrix/client/v3/rooms/${room(roomId)}/send/${type}/media${Date.now()}x${sequence++}`,
      owner,
      content
    )
  const upload = async (bytes, mimetype, name) =>
    (
      await call(
        'POST',
        `/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`,
        owner,
        bytes,
        mimetype
      )
    ).content_uri
  // One upload per message: a file shared by every message would be fetched once
  const media = async (count, file, mimetype, msgtype, info = {}) => {
    const bytes = fixture(file)
    for (let i = 0; i < count; i += 1) {
      const url = await upload(bytes, mimetype, `${i}-${file}`)
      await send('m.room.message', {
        msgtype,
        body: `${i}-${file}`,
        url,
        info: { mimetype, size: bytes.length, ...info }
      })
    }
  }
  await media(6, 'report.pdf', 'application/pdf', 'm.file')
  await media(3, 'clip.mp4', 'video/mp4', 'm.video')
  await media(3, 'clip.webm', 'video/webm', 'm.video')
  const { event_id: root } = await send('m.room.message', {
    msgtype: 'm.text',
    body: 'Perf thread root'
  })
  for (let i = 0; i < 30; i += 1)
    await send('m.room.message', {
      msgtype: 'm.text',
      body: `Thread reply ${i}`,
      'm.relates_to': {
        rel_type: 'm.thread',
        event_id: root,
        is_falling_back: true,
        'm.in_reply_to': { event_id: root }
      }
    })
  await send('org.matrix.msc3381.poll.start', {
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': 'Perf poll?' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: ['One', 'Two', 'Three'].map((text, i) => ({
        id: `a${i}`,
        'org.matrix.msc1767.text': text
      }))
    },
    'org.matrix.msc1767.text': 'Perf poll?'
  })
  const { event_id: pinned } = await send('m.room.message', {
    msgtype: 'm.text',
    body: 'Perf pinned message'
  })
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.pinned_events`,
    owner,
    { pinned: [pinned] }
  )
  for (let i = 0; i < 20; i += 1)
    await send('m.room.message', {
      msgtype: 'm.text',
      body: `Link ${i} https://example.org/page-${i}`
    })
  // The photos last: the room opens on them
  await media(28, 'large-photo.png', 'image/png', 'm.image')
  await media(12, 'photo.png', 'image/png', 'm.image')
  console.log(
    `${MEDIA_ROOM}: 40 photos, 6 videos, 6 files, a thread, a poll, a pin`
  )
}
