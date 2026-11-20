// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// « Write to a person » (D758, D760) measured from both sides, on rooms seeded
// as old clients made them (raw client-server calls, as
// e2e/scripts/seed-old-groups.mjs). Every scenario has its own pair of users.
// DM_SCENARIOS_OUT=<file> appends one JSON line per scenario: what each step
// opened, m.direct of both sides, the rows of both lists. DM_MIGRATE_DRY_RUN=1
// adds what synapse-module/migrate-direct.mjs would do (slow on a used stack).
import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

import { EventType } from 'matrix-js-sdk'

import { startUser, waitFor, type ChatUser } from './chatUsers'
import { registerUser } from './registerUser'

const HOMESERVER = 'http://127.0.0.1:8008'
const RUN = Date.now().toString(36)
const enc = encodeURIComponent
const MESSAGE_TYPES = new Set(['m.room.message', 'm.room.encrypted'])

type Json = Record<string, unknown>

async function call(
  method: string,
  path: string,
  token: string | null,
  body?: unknown
): Promise<Json> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    ...(body !== undefined && { body: JSON.stringify(body) })
  })
  const json = (await response.json()) as Json
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

const login = async (user: string, password: string): Promise<string> =>
  (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password
    })
  ).access_token as string

type Side = 'a' | 'b' | 'c'

interface SeededRoom {
  label: string
  roomId: string
  /** A group D758 never reuses: named, topic, avatar, space, three people. */
  excluded: boolean
}

interface Pair {
  names: Record<Side, string>
  ids: Record<Side, string>
  tokens: Partial<Record<Side, string>>
  rooms: SeededRoom[]
}

/** What one scenario seeds, with raw calls, as an older client would have. */
class Seed {
  #seq = 0
  constructor(readonly pair: Pair) {}

  #token(side: Side): string {
    const token = this.pair.tokens[side]
    if (!token) throw new Error(`no user ${side}`)
    return token
  }

  #room(label: string): string {
    const room = this.pair.rooms.find(entry => entry.label === label)
    if (!room) throw new Error(`no room ${label}`)
    return room.roomId
  }

  /** A room made by `from` (preset private_chat), joined by the others. */
  async room(
    label: string,
    options: {
      from?: Side
      with?: Side[]
      excluded?: boolean
      create?: Json
    } = {}
  ): Promise<string> {
    const from = options.from ?? 'a'
    const others = options.with ?? ['b']
    const { room_id: roomId } = (await call(
      'POST',
      '/_matrix/client/v3/createRoom',
      this.#token(from),
      {
        preset: 'private_chat',
        invite: others.map(side => this.pair.ids[side]),
        ...options.create
      }
    )) as { room_id: string }
    for (const side of others) {
      await call(
        'POST',
        `/_matrix/client/v3/join/${enc(roomId)}`,
        this.#token(side),
        {}
      )
    }
    this.pair.rooms.push({
      label,
      roomId,
      excluded: options.excluded ?? false
    })
    return roomId
  }

  /** `count` messages, sent in turn by a and b (encrypted: fake ciphertext). */
  async talk(label: string, count: number, encrypted = false): Promise<void> {
    const roomId = this.#room(label)
    for (let i = 0; i < count; i++) {
      const type = encrypted ? 'm.room.encrypted' : 'm.room.message'
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${enc(roomId)}/send/${type}/s${RUN}${String(this.#seq++)}`,
        this.#token(i % 2 === 0 ? 'a' : 'b'),
        encrypted
          ? { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: `x${String(i)}` }
          : { msgtype: 'm.text', body: `${label} message ${String(i)}` }
      )
    }
  }

  /** m.direct of `side`: the other person mapped to these rooms. */
  async direct(side: 'a' | 'b', labels: string[]): Promise<void> {
    const other = side === 'a' ? 'b' : 'a'
    await call(
      'PUT',
      `/_matrix/client/v3/user/${enc(this.pair.ids[side])}/account_data/m.direct`,
      this.#token(side),
      { [this.pair.ids[other]]: labels.map(label => this.#room(label)) }
    )
  }

  /**
   * A new display name: a new member event in every room, whose
   * prev_content is the join, no longer the is_direct invitation.
   */
  async rename(side: Side, name: string): Promise<void> {
    await call(
      'PUT',
      `/_matrix/client/v3/profile/${enc(this.pair.ids[side])}/displayname`,
      this.#token(side),
      { displayname: name }
    )
  }

  async leave(side: Side, label: string): Promise<void> {
    await call(
      'POST',
      `/_matrix/client/v3/rooms/${enc(this.#room(label))}/leave`,
      this.#token(side),
      {}
    )
  }
}

const isDirect = { is_direct: true }
const encryption = {
  initial_state: [
    {
      type: 'm.room.encryption',
      state_key: '',
      content: { algorithm: 'm.megolm.v1.aes-sha2' }
    }
  ]
}

interface Scenario {
  id: string
  title: string
  /**
   * A conversation D758 must reuse exists: a DM, or a group of two of class
   * B. 'open' when the need does not say (recorded, not asserted).
   */
  hasConversation: boolean | 'open'
  withThird?: boolean
  seed(seed: Seed): Promise<void>
}

const SCENARIOS: Scenario[] = [
  {
    id: '1',
    title: 'only a DM, with history',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '2',
    title: 'only a DM, empty',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '3',
    title: 'only an unnamed group of two, with history',
    hasConversation: true,
    seed: async s => {
      await s.room('grp')
      await s.talk('grp', 4)
    }
  },
  {
    id: '4',
    title: 'only an unnamed group of two, empty',
    hasConversation: true,
    seed: async s => {
      await s.room('grp')
    }
  },
  {
    id: '5',
    title: 'empty DM in m.direct + group with history',
    hasConversation: true,
    seed: async s => {
      await s.room('grp')
      await s.talk('grp', 4)
      await s.room('dm', { create: isDirect })
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '6',
    title: 'DM and group with history, DM newer',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.room('grp')
      await s.talk('grp', 3)
      await s.talk('dm', 3)
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '7',
    title: 'DM and group with history, group newer',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.room('grp')
      await s.talk('dm', 3)
      await s.talk('grp', 3)
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '8',
    title: 'DM with history + empty group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.room('grp')
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '9',
    title: 'is_direct DM missing from m.direct of both + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.room('grp')
      await s.talk('grp', 2)
    }
  },
  {
    id: '10',
    title: 'DM in m.direct of A only + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.room('grp')
      await s.talk('grp', 2)
      await s.direct('a', ['dm'])
    }
  },
  {
    id: '9l',
    title:
      'is_direct DM missing from m.direct of both, 30 messages (invite out of the window) + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 30)
      await s.room('grp')
      await s.talk('grp', 2)
    }
  },
  {
    id: '10l',
    title:
      'DM in m.direct of A only, 30 messages (invite out of the window) + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 30)
      await s.room('grp')
      await s.talk('grp', 2)
      await s.direct('a', ['dm'])
    }
  },
  {
    id: '9p',
    title:
      'is_direct DM missing from m.direct of both, both renamed since (invite no longer readable) + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.room('grp')
      await s.talk('grp', 2)
      await s.rename('b', 'B renamed')
      await s.rename('a', 'A renamed')
    }
  },
  {
    id: '10p',
    title:
      'DM in m.direct of A only, both renamed since (invite no longer readable) + newer group',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.room('grp')
      await s.talk('grp', 2)
      await s.direct('a', ['dm'])
      await s.rename('b', 'B renamed')
      await s.rename('a', 'A renamed')
    }
  },
  {
    id: '11',
    title: 'two groups (one bigger, one newer) + empty DM',
    hasConversation: true,
    seed: async s => {
      await s.room('grpBig')
      await s.talk('grpBig', 6)
      await s.room('grpNew')
      await s.talk('grpNew', 2)
      await s.room('dm', { create: isDirect })
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
    }
  },
  {
    id: '12',
    title: 'only a named group of two',
    hasConversation: false,
    seed: async s => {
      await s.room('named', { create: { name: 'Project X' }, excluded: true })
      await s.talk('named', 3)
    }
  },
  {
    id: '13a',
    title: 'only an unnamed group of two with a topic',
    hasConversation: false,
    seed: async s => {
      await s.room('topic', { create: { topic: 'Plans' }, excluded: true })
      await s.talk('topic', 2)
    }
  },
  {
    id: '13b',
    title: 'only an unnamed group of two with an avatar',
    hasConversation: false,
    seed: async s => {
      await s.room('avatar', {
        create: {
          initial_state: [
            {
              type: 'm.room.avatar',
              state_key: '',
              content: { url: 'mxc://localhost/avatar' }
            }
          ]
        },
        excluded: true
      })
      await s.talk('avatar', 2)
    }
  },
  {
    id: '13c',
    title: 'only an unnamed group of two in a space',
    hasConversation: false,
    seed: async s => {
      const spaceId = await s.room('space', {
        create: { creation_content: { type: 'm.space' } },
        excluded: true
      })
      await s.room('inSpace', {
        create: {
          initial_state: [
            {
              type: 'm.space.parent',
              state_key: spaceId,
              content: { via: ['localhost'], canonical: true }
            }
          ]
        },
        excluded: true
      })
      await s.talk('inSpace', 2)
    }
  },
  {
    id: '13d',
    title:
      'only an unnamed group of two linked from a space (m.space.child only)',
    hasConversation: false,
    seed: async s => {
      const roomId = await s.room('childOnly', { excluded: true })
      await s.talk('childOnly', 2)
      await s.room('space', {
        create: {
          creation_content: { type: 'm.space' },
          initial_state: [
            {
              type: 'm.space.child',
              state_key: roomId,
              content: { via: ['localhost'] }
            }
          ]
        },
        excluded: true
      })
    }
  },
  {
    id: '14',
    title: 'only a group of two that B left',
    hasConversation: 'open',
    seed: async s => {
      await s.room('grp')
      await s.talk('grp', 3)
      await s.leave('b', 'grp')
    }
  },
  {
    id: '15',
    title: 'only a DM that B left (D357 asks back)',
    hasConversation: true,
    seed: async s => {
      await s.room('dm', { create: isDirect })
      await s.talk('dm', 3)
      await s.direct('a', ['dm'])
      await s.direct('b', ['dm'])
      await s.leave('b', 'dm')
    }
  },
  {
    id: '16a',
    title: 'only an encrypted DM, with history',
    hasConversation: true,
    seed: async s => {
      await s.room('dmE2e', { create: { ...isDirect, ...encryption } })
      await s.talk('dmE2e', 3, true)
      await s.direct('a', ['dmE2e'])
      await s.direct('b', ['dmE2e'])
    }
  },
  {
    id: '16b',
    title: 'only an encrypted unnamed group of two, with history',
    hasConversation: true,
    seed: async s => {
      await s.room('grpE2e', { create: encryption })
      await s.talk('grpE2e', 3, true)
    }
  },
  {
    id: '17',
    title: 'only an unnamed group of three',
    hasConversation: false,
    withThird: true,
    seed: async s => {
      await s.room('three', { with: ['b', 'c'], excluded: true })
      await s.talk('three', 3)
    }
  },
  {
    id: '18',
    title: 'nothing at all',
    hasConversation: false,
    seed: () => Promise.resolve()
  }
]

/** DM_SCENARIOS=9p,10p seeds and runs those alone: seeding is slow on a busy stack. */
const CHOSEN = process.env.DM_SCENARIOS
  ? SCENARIOS.filter(scenario =>
      process.env.DM_SCENARIOS?.split(',').includes(scenario.id)
    )
  : SCENARIOS

// --- reading the server ----------------------------------------------------

async function readDirect(pair: Pair, side: 'a' | 'b'): Promise<Json> {
  try {
    return await call(
      'GET',
      `/_matrix/client/v3/user/${enc(pair.ids[side])}/account_data/m.direct`,
      pair.tokens[side] ?? null
    )
  } catch {
    return {}
  }
}

async function readMessageIds(
  token: string,
  roomId: string
): Promise<string[]> {
  const read = await call(
    'GET',
    `/_matrix/client/v3/rooms/${enc(roomId)}/messages?dir=b&limit=1000`,
    token
  ).catch((error: unknown) => ({ refused: String(error) }))
  if (!('chunk' in read)) return ['refused']
  const { chunk } = read as { chunk: { type: string; event_id: string }[] }
  return chunk
    .filter(event => MESSAGE_TYPES.has(event.type))
    .map(event => event.event_id)
}

async function readJoined(token: string): Promise<string[]> {
  return (
    (await call('GET', '/_matrix/client/v3/joined_rooms', token)) as {
      joined_rooms: string[]
    }
  ).joined_rooms
}

async function readMembership(
  admin: string,
  roomId: string,
  userId: string
): Promise<string | undefined> {
  const { state } = (await call(
    'GET',
    `/_synapse/admin/v1/rooms/${enc(roomId)}/state`,
    admin
  )) as { state: { type: string; state_key: string; content: Json }[] }
  return state.find(
    event => event.type === 'm.room.member' && event.state_key === userId
  )?.content.membership as string | undefined
}

/** Message ids and membership of every seeded room, for a and b. */
async function readHistory(pair: Pair): Promise<Json> {
  const out: Json = {}
  for (const room of pair.rooms) {
    for (const side of ['a', 'b'] as const) {
      out[`${room.label}/${side}`] = await readMessageIds(
        pair.tokens[side] ?? '',
        room.roomId
      )
    }
  }
  return out
}

// --- the clients -----------------------------------------------------------

const sortedJson = (value: unknown): string =>
  JSON.stringify(
    Object.entries((value ?? {}) as Json)
      .map(([key, ids]) => [
        key,
        [...((ids as string[] | undefined) ?? [])].sort()
      ])
      .sort()
  )

/** The client holds what the server has: its rooms and its m.direct. */
async function settle(
  user: ChatUser,
  pair: Pair,
  side: 'a' | 'b',
  rooms: readonly string[]
): Promise<void> {
  await waitFor(async () => {
    const client = user.chat.client
    const loaded = rooms.every(
      id => client.getRoom(id)?.getMyMembership() === 'join'
    )
    const local = client.getAccountData(EventType.Direct)?.getContent() ?? {}
    return (
      loaded && sortedJson(local) === sortedJson(await readDirect(pair, side))
    )
  })
}

interface StepRecord {
  actor: 'a' | 'b'
  opened: string
  created: boolean
  error?: string
  directAfterOpen: { a: Json; b: Json }
  directAfterList: { a: Json; b: Json }
  rows: { a: Record<string, string>; b: Record<string, string> }
}

async function run(scenario: Scenario): Promise<string[]> {
  const pair = pairs.get(scenario.id)
  if (!pair) throw new Error('not seeded')
  const label = new Map(pair.rooms.map(room => [room.roomId, room.label]))
  const nameOf = (roomId: string): string => {
    if (!label.has(roomId)) label.set(roomId, `new${String(label.size)}`)
    return label.get(roomId) ?? roomId
  }
  const a = await startUser(pair.names.a, { isNewDevice: true })
  const b = await startUser(pair.names.b, { isNewDevice: true })
  const users = { a, b }
  const record: Json = {
    id: scenario.id,
    title: scenario.title,
    seeded: pair.rooms.map(room => `${room.label}=${room.roomId}`),
    migrateDirect: Object.fromEntries(
      pair.rooms.map(room => [room.label, migrate.get(room.roomId) ?? 'absent'])
    ),
    directAfterSeed: seedDirect.get(scenario.id),
    messages: Object.fromEntries(
      Object.entries(history.get(scenario.id) ?? {}).map(([key, ids]) => [
        key,
        (ids as string[]).length
      ])
    )
  }
  const steps: StepRecord[] = []
  try {
    for (const side of ['a', 'b'] as const) {
      const joined = (await readJoined(pair.tokens[side] ?? '')).filter(id =>
        label.has(id)
      )
      await settle(users[side], pair, side, joined)
    }
    record.directAfterSync = {
      a: await readDirect(pair, 'a'),
      b: await readDirect(pair, 'b')
    }

    for (const actor of ['a', 'b', 'a'] as const) {
      const other = actor === 'a' ? 'b' : 'a'
      const before = await readJoined(pair.tokens[actor] ?? '')
      const result = await users[actor].app.rooms.startDirectChat(
        pair.ids[other],
        'pointer'
      )
      const opened = result.ok ? result.roomId : ''
      const directAfterOpen = {
        a: await readDirect(pair, 'a'),
        b: await readDirect(pair, 'b')
      }
      const created =
        result.ok &&
        !before.includes(opened) &&
        !pair.rooms.some(room => room.roomId === opened)
      // The other side joins the invitation, as LiveUpdates does (D248)
      if (
        result.ok &&
        (await readMembership(admin, opened, pair.ids[other])) === 'invite'
      ) {
        await waitFor(
          async () => (await users[other].app.rooms.acceptInvites()) > 0
        )
      }
      const rows: StepRecord['rows'] = { a: {}, b: {} }
      for (const side of ['a', 'b'] as const) {
        const joined = (await readJoined(pair.tokens[side] ?? '')).filter(
          id => label.has(id) || id === opened
        )
        await settle(users[side], pair, side, joined)
        const list = await waitFor(async () => {
          const entries = await users[side].app.rooms.fetchRoomList()
          // ponytail: a space may be listed apart; only conversations awaited
          return joined
            .filter(id => nameOf(id) !== 'space')
            .every(id => entries.some(e => e.room.id === id))
            ? entries
            : null
        })
        for (const entry of list) {
          if (joined.includes(entry.room.id)) {
            rows[side][nameOf(entry.room.id)] = entry.room.kind
          }
        }
      }
      // The list writes m.direct too (#repairDirect): read after it settles
      for (const side of ['a', 'b'] as const) {
        await settle(users[side], pair, side, [])
      }
      steps.push({
        actor,
        opened: result.ok ? nameOf(opened) : 'error',
        created,
        ...(!result.ok && { error: result.error }),
        directAfterOpen,
        directAfterList: {
          a: await readDirect(pair, 'a'),
          b: await readDirect(pair, 'b')
        },
        rows
      })
    }
  } finally {
    a.chat.stop()
    b.chat.stop()
  }
  record.steps = steps
  const historyAfter = await readHistory(pair)
  const joinedAfter = {
    a: await readJoined(pair.tokens.a ?? ''),
    b: await readJoined(pair.tokens.b ?? '')
  }
  record.historyKept =
    JSON.stringify(historyAfter) === JSON.stringify(history.get(scenario.id))
  if (process.env.DM_SCENARIOS_OUT) {
    appendFileSync(process.env.DM_SCENARIOS_OUT, `${JSON.stringify(record)}\n`)
  }

  // The invariants of the need, every broken one listed at once
  const broken: string[] = []
  if (!record.historyKept) broken.push('history changed (D679, D758)')
  for (const side of ['a', 'b'] as const) {
    for (const roomId of joinedBefore.get(`${scenario.id}/${side}`) ?? []) {
      if (!joinedAfter[side].includes(roomId)) {
        broken.push(`${side} no longer in ${nameOf(roomId)}`)
      }
    }
  }
  for (const step of steps) {
    if (step.error) broken.push(`${step.actor} failed: ${step.error}`)
    if (scenario.hasConversation === true && step.created) {
      broken.push(
        `${step.actor} made a new room beside the conversation (D758)`
      )
    }
    if (pair.rooms.some(room => room.excluded && room.label === step.opened)) {
      broken.push(`${step.actor} reused the group ${step.opened} (D758)`)
    }
    const listed =
      step.directAfterOpen[step.actor][pair.ids[step.actor === 'a' ? 'b' : 'a']]
    const openedId = [...label].find(([, name]) => name === step.opened)?.[0]
    if (!(listed as string[] | undefined)?.includes(openedId ?? '')) {
      broken.push(
        `${step.actor} did not write ${step.opened} to m.direct (D760)`
      )
    }
  }
  const opened = new Set(steps.map(step => step.opened))
  if (opened.size > 1) {
    broken.push(
      `the sides open different rooms: ${steps.map(s => `${s.actor}→${s.opened}`).join(', ')}`
    )
  }
  return broken
}

// --- seeding, before any client starts -------------------------------------

let admin = ''
const pairs = new Map<string, Pair>()
const history = new Map<string, Json>()
const joinedBefore = new Map<string, string[]>()
const seedDirect = new Map<string, Json>()
/** room id → what migrate-direct.mjs would do, in a dry run on the seed. */
const migrate = new Map<string, string>()

beforeAll(async () => {
  admin = await login('tomadmin', 'tomadmin-password')
  for (const scenario of CHOSEN) {
    const sides: Side[] = scenario.withThird ? ['a', 'b', 'c'] : ['a', 'b']
    const names = Object.fromEntries(
      (['a', 'b', 'c'] as const).map(side => [
        side,
        `dm${RUN}s${scenario.id}${side}`
      ])
    ) as Record<Side, string>
    const pair: Pair = {
      names,
      ids: Object.fromEntries(
        Object.entries(names).map(([side, name]) => [
          side,
          `@${name}:localhost`
        ])
      ) as Record<Side, string>,
      tokens: {},
      rooms: []
    }
    for (const side of sides) {
      await registerUser(HOMESERVER, names[side], 'password')
      pair.tokens[side] = await login(names[side], 'password')
    }
    await scenario.seed(new Seed(pair))
    pairs.set(scenario.id, pair)
    history.set(scenario.id, await readHistory(pair))
    seedDirect.set(scenario.id, {
      a: await readDirect(pair, 'a'),
      b: await readDirect(pair, 'b')
    })
    for (const side of ['a', 'b'] as const) {
      joinedBefore.set(
        `${scenario.id}/${side}`,
        (await readJoined(pair.tokens[side] ?? '')).filter(id =>
          pair.rooms.some(room => room.roomId === id)
        )
      )
    }
  }
  // What the migration of D679 would do on the same rooms, untouched yet.
  // ponytail: opt-in, it reads every room of the server (minutes on a used
  // stack); the invariants below do not depend on it
  if (!process.env.DM_MIGRATE_DRY_RUN) return
  const dry = spawnSync(
    'node',
    [
      join(process.cwd(), 'synapse-module/migrate-direct.mjs'),
      '--users',
      `^@dm${RUN}s`,
      '--csv'
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        SYNAPSE_URL: HOMESERVER,
        ADMIN_TOKEN: admin,
        SERVER_NAME: 'localhost',
        LISTENER: '@twake-assistant:localhost'
      }
    }
  )
  if (dry.status !== 0) throw new Error(`migrate-direct: ${dry.stderr}`)
  for (const line of dry.stdout.trim().split('\n').slice(1)) {
    const [, room, kind, , count, canonical, action] = line
      .split('","')
      .map(cell => cell.replaceAll('"', ''))
    if (!room) continue
    const said = `${kind ? `${kind} ` : ''}${action ?? ''}${canonical === 'yes' ? ' (canonical)' : ''} [${count ?? ''} msg]`
    migrate.set(
      room,
      migrate.has(room) ? `${migrate.get(room) ?? ''}; ${said}` : said
    )
  }
}, 1_800_000)

describe('writing to a person on a real Synapse, both sides (D758, D760)', () => {
  it.each(CHOSEN.map(scenario => [scenario.id, scenario.title, scenario]))(
    '%s. %s: same room on both sides, history kept, no stray room',
    async (_id, _title, scenario) => {
      expect(await run(scenario)).toEqual([])
    },
    240_000
  )
})
