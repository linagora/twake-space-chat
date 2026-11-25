// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// PR #1379, e2e former-conversations.e2e.ts:58 (2026-11-20): « Message »
// clicked as the page loads, before the sync brought the rooms, chose among
// the rooms the client held (none) and opened the empty DM of m.direct, or
// an older group, written to m.direct for good. The conversation with a
// person is chosen on every candidate, whatever the list loaded: the room
// index and the server copy of m.direct find them, and the rule runs once
// the sync brought them (no timer decides; see the cold run of
// directRoomScenarios).
import { EventType } from 'matrix-js-sdk'

import { startUser, waitFor, type ChatUser } from './chatUsers'
import { registerUser } from './registerUser'

const HOMESERVER = 'http://127.0.0.1:8008'
const RUN = Date.now().toString(36)
const enc = encodeURIComponent

type Json = Record<string, unknown>

async function call(
  method: string,
  path: string,
  token: string,
  body?: unknown
): Promise<Json> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    ...(body !== undefined && { body: JSON.stringify(body) })
  })
  const json = (await response.json()) as Json
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

interface Account {
  name: string
  id: string
  token: string
}

async function signUp(name: string): Promise<Account> {
  await registerUser(HOMESERVER, name, 'password')
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: name },
      password: 'password'
    })
  })
  const { access_token: token } = (await response.json()) as {
    access_token: string
  }
  return { name, id: `@${name}:localhost`, token }
}

let seq = 0

/** A room of two made by `a` as an older client did, joined by `b`. */
async function roomOfTwo(
  a: Account,
  b: Account,
  create: Json = {}
): Promise<string> {
  const { room_id: roomId } = (await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    a.token,
    { preset: 'private_chat', invite: [b.id], ...create }
  )) as { room_id: string }
  await call('POST', `/_matrix/client/v3/join/${enc(roomId)}`, b.token, {})
  return roomId
}

async function talk(
  roomId: string,
  people: Account[],
  count: number
): Promise<void> {
  for (let i = 0; i < count; i++) {
    const from = people[i % people.length]
    if (!from) continue
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${enc(roomId)}/send/m.room.message/b${RUN}${String(seq++)}`,
      from.token,
      { msgtype: 'm.text', body: `message ${String(i)}` }
    )
  }
}

const readAccountData = (account: Account, type: string): Promise<Json> =>
  call(
    'GET',
    `/_matrix/client/v3/user/${enc(account.id)}/account_data/${type}`,
    account.token
  ).catch((): Json => ({}))

/**
 * Holds the response of the first request of the room list (sliding sync,
 * not the room index) until `release`, so that « Message » is clicked
 * before the client holds any room, as in the e2e. Released after 20 s
 * anyway: the client must not hang if it awaits that response to start.
 */
function holdFirstSync(): { release: () => void; restore: () => void } {
  const realFetch = globalThis.fetch
  let release = (): void => undefined
  const gate = new Promise<void>(resolve => {
    const fallback = setTimeout(resolve, 20_000)
    release = () => {
      clearTimeout(fallback)
      resolve()
    }
  })
  let isHeld = false
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString()
    const body = typeof init?.body === 'string' ? init.body : ''
    const isListSync =
      url.includes('msc3575/sync') && !body.includes('room-index')
    const response = await realFetch(input, init)
    if (isListSync && !isHeld) {
      isHeld = true
      await gate
    }
    return response
  }
  return {
    release: () => {
      release()
    },
    restore: () => {
      globalThis.fetch = realFetch
    }
  }
}

interface Seeded {
  a: Account
  b: Account
  olderGroup: string
  newerGroup: string
  emptyDm: string
}

/** Empty DM in m.direct of a, older group, newer group, both with messages. */
async function seed(tag: string): Promise<Seeded> {
  const a = await signUp(`early${RUN}${tag}a`)
  const b = await signUp(`early${RUN}${tag}b`)
  const olderGroup = await roomOfTwo(a, b)
  await talk(olderGroup, [a, b], 4)
  const newerGroup = await roomOfTwo(a, b)
  await talk(newerGroup, [a, b], 3)
  const emptyDm = await roomOfTwo(a, b, { is_direct: true })
  await call(
    'PUT',
    `/_matrix/client/v3/user/${enc(a.id)}/account_data/m.direct`,
    a.token,
    { [b.id]: [emptyDm] }
  )
  return { a, b, olderGroup, newerGroup, emptyDm }
}

/** « Message » on the profile of b: what opened, and what m.direct got. */
async function writeToB(
  user: ChatUser,
  seeded: Seeded,
  beforeAwait: () => void = () => undefined
): Promise<Json> {
  const { a, b, olderGroup, newerGroup, emptyDm } = seeded
  const roomsAtClick = user.chat.client.getRooms().length
  const started = user.app.rooms.startDirectChat(b.id, 'pointer')
  beforeAwait()
  const result = await started
  const labels = new Map([
    [olderGroup, 'older group'],
    [newerGroup, 'newer group'],
    [emptyDm, 'empty DM']
  ])
  const name = (roomId: string): string =>
    labels.get(roomId) ?? `another room (${roomId})`
  const direct = (await readAccountData(a, 'm.direct'))[b.id] as
    string[] | undefined
  const record = await readAccountData(a, 'app.twake.chat.direct_migrated')
  return {
    roomsAtClick,
    opened: result.ok ? name(result.roomId) : result.error,
    olderGroupInDirect: direct?.includes(olderGroup) ?? false,
    olderGroupRecorded: JSON.stringify(record).includes(olderGroup)
  }
}

describe('« Message » before the sync brought the rooms (PR #1379)', () => {
  it('opens the newer group with messages, not the empty DM of m.direct, and never writes the older group to m.direct', async () => {
    const seeded = await seed('h')
    const held = holdFirstSync()
    let user: ChatUser | null = null
    let releasing: ReturnType<typeof setTimeout> | undefined
    try {
      user = await startUser(seeded.a.name, { isNewDevice: true })
      // Clicked 0.5 s after the page loaded: the rooms come 2 s later
      const outcome = await writeToB(user, seeded, () => {
        releasing = setTimeout(held.release, 2_000)
      })
      expect(outcome).toEqual({
        roomsAtClick: 0,
        opened: 'newer group',
        olderGroupInDirect: false,
        olderGroupRecorded: false
      })
    } finally {
      clearTimeout(releasing)
      held.release()
      held.restore()
      user?.chat.stop()
    }
  }, 120_000)

  // Control, same seed: once the client holds every room, the rule of the
  // choice opens the newer group (the expectation above is the need, not a
  // guess)
  it('opens the newer group when clicked once the client holds every room', async () => {
    const seeded = await seed('s')
    const { olderGroup, newerGroup, emptyDm } = seeded
    const user = await startUser(seeded.a.name, { isNewDevice: true })
    try {
      const client = user.chat.client
      await waitFor(() =>
        Promise.resolve(
          [olderGroup, newerGroup, emptyDm].every(
            id => client.getRoom(id)?.getMyMembership() === 'join'
          ) && client.getAccountData(EventType.Direct) !== undefined
        )
      )
      expect(await writeToB(user, seeded)).toEqual({
        roomsAtClick: 3,
        opened: 'newer group',
        olderGroupInDirect: false,
        olderGroupRecorded: false
      })
    } finally {
      user.chat.stop()
    }
  }, 120_000)
})
