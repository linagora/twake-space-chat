import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

import { EventType } from 'matrix-js-sdk'
import { type MSC3575SlidingSyncRequest } from 'matrix-js-sdk/lib/sliding-sync'

import { startUser, waitFor, type ChatUser } from './chatUsers'
import { registerUser } from './registerUser'
import { ROOM_LIST } from '../MatrixRoomListReader'
import { ROOM_INDEX_CONNECTION } from '../roomIndex'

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
  excluded: boolean
}

interface Pair {
  names: Record<Side, string>
  ids: Record<Side, string>
  tokens: Partial<Record<Side, string>>
  rooms: SeededRoom[]
}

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

  async direct(side: 'a' | 'b', labels: string[]): Promise<void> {
    const other = side === 'a' ? 'b' : 'a'
    await call(
      'PUT',
      `/_matrix/client/v3/user/${enc(this.pair.ids[side])}/account_data/m.direct`,
      this.#token(side),
      { [this.pair.ids[other]]: labels.map(label => this.#room(label)) }
    )
  }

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
  hasConversation: boolean | 'open'
  conversation?: string
  withThird?: boolean
  emptyDuplicate?: string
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
    conversation: 'grp',
    emptyDuplicate: 'dm',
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
    conversation: 'dm',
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
    conversation: 'dm',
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
    emptyDuplicate: 'dm',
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

const CHOSEN = process.env.DM_SCENARIOS
  ? SCENARIOS.filter(scenario =>
      process.env.DM_SCENARIOS?.split(',').includes(scenario.id)
    )
  : SCENARIOS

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

async function readRecord(
  pair: Pair,
  side: 'a' | 'b'
): Promise<{ added: Json; left?: unknown }> {
  const record = await call(
    'GET',
    `/_matrix/client/v3/user/${enc(pair.ids[side])}/account_data/app.twake.chat.direct_migrated`,
    pair.tokens[side] ?? null
  ).catch((): Json => ({}))
  return {
    added: (record.added ?? {}) as Json,
    ...('left' in record && { left: record.left })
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

const sortedJson = (value: unknown): string =>
  JSON.stringify(
    Object.entries((value ?? {}) as Json)
      .map(([key, ids]) => [
        key,
        [...((ids as string[] | undefined) ?? [])].sort()
      ])
      .sort()
  )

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
  how: 'write' | 'open'
  opened: string
  created: boolean
  error?: string
  ms: number
  atClick?: { rooms: number; hasDirect: boolean; isOwnHold?: boolean }
  directAfterOpen: { a: Json; b: Json }
  addedByStep: string[]
  unrecorded: string[]
  directAfterList: { a: Json; b: Json }
  rows: { a: Record<string, string>; b: Record<string, string> }
}

type Mode = 'warm' | 'cold'

const keyOf = (scenario: Scenario, mode: Mode): string =>
  mode === 'warm' ? scenario.id : `${scenario.id}c`

type Summary = {
  actor: string
  how: string
  opened: string
  created: boolean
  directAfterOpen: { a: Json; b: Json }
  directAfterList: { a: Json; b: Json }
}[]

const warmSummaries = new Map<string, Summary>()

async function run(
  scenario: Scenario,
  mode: Mode = 'warm'
): Promise<{ broken: string[]; summary: Summary }> {
  const key = keyOf(scenario, mode)
  const isCold = mode === 'cold'
  const pair = pairs.get(key)
  if (!pair) throw new Error('not seeded')
  const label = new Map(pair.rooms.map(room => [room.roomId, room.label]))
  const nameOf = (roomId: string): string => {
    if (!label.has(roomId)) label.set(roomId, `new${String(label.size)}`)
    return label.get(roomId) ?? roomId
  }
  const settleJoined = async (
    user: ChatUser,
    side: 'a' | 'b'
  ): Promise<void> => {
    const joined = (await readJoined(pair.tokens[side] ?? '')).filter(id =>
      label.has(id)
    )
    await settle(user, pair, side, joined)
  }
  const startB = (): Promise<ChatUser> =>
    startUser(pair.names.b, { isNewDevice: true })
  const b0 = isCold ? await startB() : null
  if (b0) {
    await waitFor(
      async () => (await b0.chat.repository.fetchSyncState()) === 'ready'
    )
    await settleJoined(b0, 'b')
  }
  if (isCold) coldStart.arm()
  const a = await startUser(pair.names.a, { isNewDevice: true })
  const users = { a, b: b0 ?? (await startB()) }
  const record: Json = {
    id: scenario.id,
    mode,
    title: scenario.title,
    seeded: pair.rooms.map(room => `${room.label}=${room.roomId}`),
    migrateDirect: Object.fromEntries(
      pair.rooms.map(room => [room.label, migrate.get(room.roomId) ?? 'absent'])
    ),
    directAfterSeed: seedDirect.get(key),
    messages: Object.fromEntries(
      Object.entries(history.get(key) ?? {}).map(([room, ids]) => [
        room,
        (ids as string[]).length
      ])
    )
  }
  const steps: StepRecord[] = []
  const unlisted: string[] = []
  const links: Record<string, string | null> = {}
  const emptyId = pair.rooms.find(
    room => room.label === scenario.emptyDuplicate
  )?.roomId
  let reappeared: boolean | undefined
  try {
    if (!isCold) {
      for (const side of ['a', 'b'] as const) {
        await settleJoined(users[side], side)
      }
    }
    record.directAfterSync = {
      a: await readDirect(pair, 'a'),
      b: await readDirect(pair, 'b')
    }

    let conversation = ''
    for (const [index, [actor, how]] of (
      [
        ['a', 'write'],
        ['b', 'open'],
        ['b', 'write'],
        ['a', 'write']
      ] as const
    ).entries()) {
      const other = actor === 'a' ? 'b' : 'a'
      const isColdStep = isCold && index < 2
      if (isColdStep && actor === 'b') {
        users.b.chat.stop()
        coldStart.arm()
        users.b = await startB()
      }
      const before = await readJoined(pair.tokens[actor] ?? '')
      const directBefore = await readDirect(pair, actor)
      const client = users[actor].chat.client
      const atClick: StepRecord['atClick'] = isColdStep
        ? {
            rooms: client.getRooms().length,
            hasDirect: client.getAccountData(EventType.Direct) !== undefined
          }
        : undefined
      const clicked = Date.now()
      let result: { ok: true; roomId: string } | { ok: false; error: string }
      if (how === 'open') {
        const opening = users[actor].app.rooms.adoptConversation(conversation)
        await (isColdStep ? openCold(opening) : opening)
        result = { ok: true, roomId: conversation }
      } else {
        result = await users[actor].app.rooms.startDirectChat(
          pair.ids[other],
          'pointer'
        )
      }
      const ms = Date.now() - clicked
      if (atClick) {
        const token = client.getAccessToken() ?? ''
        atClick.isOwnHold = (await coldStart.held) === `Bearer ${token}`
      }
      if (isColdStep) coldStart.lift()
      const opened = result.ok ? result.roomId : ''
      if (!conversation) conversation = opened
      const directAfterOpen = {
        a: await readDirect(pair, 'a'),
        b: await readDirect(pair, 'b')
      }
      const listedBefore = (directBefore[pair.ids[other]] ?? []) as string[]
      const addedByStep = (
        (directAfterOpen[actor][pair.ids[other]] ?? []) as string[]
      ).filter(id => !listedBefore.includes(id) && before.includes(id))
      const recordAfterOpen = await readRecord(pair, actor)
      const created =
        result.ok &&
        !before.includes(opened) &&
        !pair.rooms.some(room => room.roomId === opened)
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
        const awaited = joined.filter(
          id => nameOf(id) !== 'space' && id !== emptyId
        )
        const list = await waitFor(async () => {
          const entries = await users[side].app.rooms.fetchRoomList()
          return awaited.every(id => entries.some(e => e.room.id === id))
            ? entries
            : null
          // A stray empty room stays hidden: the rows say what is listed, and
          // the rooms never listed are named among the broken invariants
        }).catch(async () => {
          const entries = await users[side].app.rooms.fetchRoomList()
          unlisted.push(
            ...awaited
              .filter(id => !entries.some(e => e.room.id === id))
              .map(id => `${side} never lists ${nameOf(id)}`)
          )
          return entries
        })
        for (const entry of list) {
          if (joined.includes(entry.room.id)) {
            rows[side][nameOf(entry.room.id)] = entry.room.kind
          }
        }
      }
      for (const side of ['a', 'b'] as const) {
        await settle(users[side], pair, side, [])
      }
      steps.push({
        actor,
        how,
        addedByStep: addedByStep.map(nameOf),
        unrecorded: addedByStep
          .filter(id => recordAfterOpen.added[id] !== pair.ids[other])
          .map(nameOf),
        opened: result.ok ? nameOf(opened) : 'error',
        created,
        ...(!result.ok && { error: result.error }),
        ms,
        ...(atClick && { atClick }),
        directAfterOpen,
        directAfterList: {
          a: await readDirect(pair, 'a'),
          b: await readDirect(pair, 'b')
        },
        rows
      })
    }
    for (const side of ['a', 'b'] as const) {
      const still = await readJoined(pair.tokens[side] ?? '')
      for (const room of pair.rooms) {
        const spoken = (history.get(key)?.[`${room.label}/${side}`] ??
          []) as string[]
        if (!still.includes(room.roomId) || room.roomId === conversation)
          continue
        if (!room.excluded && spoken.length === 0) continue
        const link = await users[side].app.rooms.fetchConversationOf(
          room.roomId
        )
        links[`${room.label}/${side}`] = link
          ? nameOf(link.conversationRoomId)
          : null
      }
      const own = await users[side].app.rooms.fetchConversationOf(conversation)
      links[`conversation/${side}`] = own
        ? nameOf(own.conversationRoomId)
        : null
    }
    if (emptyId) {
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${enc(emptyId)}/send/m.room.message/late${RUN}${key}`,
        pair.tokens.b ?? null,
        { msgtype: 'm.text', body: 'still writing here' }
      )
      reappeared = await waitFor(async () =>
        (await users.a.app.rooms.fetchRoomList()).some(
          entry =>
            entry.room.id === emptyId &&
            entry.lastMessage !== null &&
            entry.unread.unreadCount > 0
        )
      ).then(
        () => true,
        () => false
      )
    }
  } finally {
    coldStart.lift()
    users.a.chat.stop()
    users.b.chat.stop()
  }
  record.steps = steps
  record.links = links
  record.reappeared = reappeared
  const historyBefore = history.get(key) ?? {}
  const historyAfter = await readHistory(pair)
  const joinedAfter = {
    a: await readJoined(pair.tokens.a ?? ''),
    b: await readJoined(pair.tokens.b ?? '')
  }
  const records = {
    a: await readRecord(pair, 'a'),
    b: await readRecord(pair, 'b')
  }
  record.records = records
  record.historyKept = Object.entries(historyBefore).every(
    ([room, ids]) =>
      (ids as string[]).length === 0 ||
      JSON.stringify(historyAfter[room]) === JSON.stringify(ids)
  )
  if (process.env.DM_SCENARIOS_OUT) {
    appendFileSync(process.env.DM_SCENARIOS_OUT, `${JSON.stringify(record)}\n`)
  }

  const broken: string[] = [...new Set(unlisted)]
  if (!record.historyKept) broken.push('history changed (D679, D758)')
  for (const side of ['a', 'b'] as const) {
    for (const roomId of joinedBefore.get(`${key}/${side}`) ?? []) {
      if (!joinedAfter[side].includes(roomId)) {
        broken.push(`${side} left ${nameOf(roomId)}`)
      }
    }
    if ('left' in records[side]) {
      broken.push(
        `${side} wrote rooms left in the record: ${JSON.stringify(records[side].left)}`
      )
    }
  }
  if (emptyId && reappeared !== true) {
    broken.push(
      `a does not list ${nameOf(emptyId)}, unread, after b wrote in it: the message is lost`
    )
  }
  for (const step of steps) {
    if (step.atClick && step.atClick.rooms > 0) {
      broken.push(
        `${step.actor} held ${String(step.atClick.rooms)} rooms at the click: not a cold start`
      )
    }
    if (step.atClick && !step.atClick.isOwnHold) {
      broken.push(
        `the first response held was not the one of ${step.actor}: not a cold start`
      )
    }
    if (step.error) broken.push(`${step.actor} failed: ${step.error}`)
    if (scenario.hasConversation === true && step.created) {
      broken.push(
        `${step.actor} made a new room beside the conversation (D758)`
      )
    }
    if (pair.rooms.some(room => room.excluded && room.label === step.opened)) {
      broken.push(`${step.actor} reused the group ${step.opened} (D758)`)
    }
    for (const name of step.unrecorded) {
      broken.push(
        `${step.actor} added ${name} to m.direct without recording it (rule 3)`
      )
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
      `the sides open different rooms: ${steps.map(s => `${s.actor} ${s.how}→${s.opened}`).join(', ')}`
    )
  }
  if (scenario.hasConversation !== 'open') {
    const last = steps.at(-1)
    for (const side of ['a', 'b'] as const) {
      const direct = Object.entries(last?.rows[side] ?? {})
        .filter(([, kind]) => kind === 'direct')
        .map(([name]) => name)
      if (direct.length !== 1) {
        broken.push(
          `${side} lists ${String(direct.length)} direct rooms: ${direct.join(', ')}`
        )
      }
    }
    if (scenario.conversation && steps[0]?.opened !== scenario.conversation) {
      broken.push(
        `the conversation is ${steps[0]?.opened ?? 'none'}, not ${scenario.conversation}`
      )
    }
    const expected = steps[0]?.opened ?? ''
    for (const [room, link] of Object.entries(links)) {
      const roomLabel = room.split('/')[0] ?? ''
      const isGroup = pair.rooms.some(r => r.label === roomLabel && r.excluded)
      const want = isGroup ? null : expected
      if (link !== want) {
        broken.push(
          `${room} leads to ${String(link)}, not ${String(want)} (rule 5)`
        )
      }
    }
  }
  const sideOf = (userId: string): string =>
    (['a', 'b', 'c'] as const).find(s => pair.ids[s] === userId) ?? userId
  const labelled = (direct: Json): Json =>
    Object.fromEntries(
      Object.entries(direct)
        .map(([userId, ids]): [string, string[]] => [
          sideOf(userId),
          ((ids as string[] | undefined) ?? []).map(nameOf).sort()
        ])
        .sort(([x], [y]) => x.localeCompare(y))
    )
  const summary: Summary = steps.map(step => ({
    actor: step.actor,
    how: step.how,
    opened: step.opened,
    created: step.created,
    directAfterOpen: {
      a: labelled(step.directAfterOpen.a),
      b: labelled(step.directAfterOpen.b)
    },
    directAfterList: {
      a: labelled(step.directAfterList.a),
      b: labelled(step.directAfterList.b)
    }
  }))
  return { broken, summary }
}

const HOLD_MS = 12_000
const FIRST_WINDOW: number[][] = [[0, 29]]

class ColdStart {
  readonly #seen = new Set<string>()
  readonly #clamped = new Set<string>()
  #isArmed = false
  #onHeld: (token: string) => void = () => undefined
  held: Promise<string> = Promise.resolve('')
  #realFetch: typeof fetch | null = null

  install(): void {
    const realFetch = globalThis.fetch
    this.#realFetch = realFetch
    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : input.toString()
      const raw = typeof init?.body === 'string' ? init.body : ''
      if (!url.includes('msc3575/sync') || !raw) return realFetch(input, init)
      const body = JSON.parse(raw) as MSC3575SlidingSyncRequest & {
        conn_id?: string
      }
      const list = body.lists?.[ROOM_LIST]
      if (body.conn_id === ROOM_INDEX_CONNECTION || !list) {
        return realFetch(input, init)
      }
      const token = new Headers(init?.headers).get('authorization') ?? ''
      const isHeld = this.#isArmed && !this.#seen.has(token)
      this.#seen.add(token)
      if (isHeld) {
        this.#isArmed = false
        this.#clamped.add(token)
        this.#onHeld(token)
      }
      const sent = this.#clamped.has(token)
        ? {
            ...init,
            body: JSON.stringify({
              ...body,
              lists: {
                ...body.lists,
                [ROOM_LIST]: { ...list, ranges: FIRST_WINDOW }
              }
            })
          }
        : init
      const response = await realFetch(input, sent)
      if (isHeld) await new Promise(resolve => setTimeout(resolve, HOLD_MS))
      return response
    }
  }

  restore(): void {
    if (this.#realFetch) globalThis.fetch = this.#realFetch
  }

  arm(): void {
    this.#isArmed = true
    this.held = new Promise<string>(resolve => {
      this.#onHeld = resolve
    })
  }

  lift(): void {
    this.#isArmed = false
    this.#clamped.clear()
  }
}

const coldStart = new ColdStart()

async function openCold(opening: Promise<unknown>): Promise<void> {
  await coldStart.held
  coldStart.lift()
  await opening
}

const FILLER_COUNT = 40

class Fillers {
  #owner = { id: '', token: '' }
  #roomIds: string[] = []

  async create(): Promise<void> {
    if (this.#roomIds.length > 0) return
    const name = `fill${RUN}`
    await registerUser(HOMESERVER, name, 'password')
    this.#owner = {
      id: `@${name}:localhost`,
      token: await login(name, 'password')
    }
    this.#roomIds = await Promise.all(
      Array.from({ length: FILLER_COUNT }, async (_, n) => {
        const { room_id: roomId } = (await call(
          'POST',
          '/_matrix/client/v3/createRoom',
          this.#owner.token,
          { preset: 'public_chat', name: `Filler ${String(n)}` }
        )) as { room_id: string }
        return roomId
      })
    )
  }

  async join(token: string): Promise<void> {
    await Promise.all(
      this.#roomIds.map(roomId =>
        call('POST', `/_matrix/client/v3/join/${enc(roomId)}`, token, {})
      )
    )
  }

  async touch(): Promise<void> {
    await call(
      'PUT',
      `/_matrix/client/v3/profile/${enc(this.#owner.id)}/displayname`,
      this.#owner.token,
      { displayname: `Filler ${String(Date.now())}` }
    )
  }
}

const fillers = new Fillers()

let admin = ''
const pairs = new Map<string, Pair>()
const history = new Map<string, Json>()
const joinedBefore = new Map<string, string[]>()
const seedDirect = new Map<string, Json>()
const migrate = new Map<string, string>()

async function seedPair(
  scenario: Scenario,
  key: string,
  prefix: string
): Promise<Pair> {
  const sides: Side[] = scenario.withThird ? ['a', 'b', 'c'] : ['a', 'b']
  const names = Object.fromEntries(
    (['a', 'b', 'c'] as const).map(side => [
      side,
      `${prefix}${scenario.id}${side}`
    ])
  ) as Record<Side, string>
  const pair: Pair = {
    names,
    ids: Object.fromEntries(
      Object.entries(names).map(([side, name]) => [side, `@${name}:localhost`])
    ) as Record<Side, string>,
    tokens: {},
    rooms: []
  }
  for (const side of sides) {
    await registerUser(HOMESERVER, names[side], 'password')
    pair.tokens[side] = await login(names[side], 'password')
  }
  await scenario.seed(new Seed(pair))
  pairs.set(key, pair)
  history.set(key, await readHistory(pair))
  seedDirect.set(key, {
    a: await readDirect(pair, 'a'),
    b: await readDirect(pair, 'b')
  })
  for (const side of ['a', 'b'] as const) {
    joinedBefore.set(
      `${key}/${side}`,
      (await readJoined(pair.tokens[side] ?? '')).filter(id =>
        pair.rooms.some(room => room.roomId === id)
      )
    )
  }
  return pair
}

beforeAll(async () => {
  admin = await login('tomadmin', 'tomadmin-password')
  for (const scenario of CHOSEN) {
    await seedPair(scenario, scenario.id, `dm${RUN}s`)
  }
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
      const { broken, summary } = await run(scenario)
      warmSummaries.set(scenario.id, summary)
      expect(broken).toEqual([])
    },
    480_000
  )
})

describe('writing to a person as the page loads, the candidates out of the first window (PR #1379, cold)', () => {
  beforeAll(async () => {
    admin ||= await login('tomadmin', 'tomadmin-password')
    await fillers.create()
    for (const scenario of CHOSEN) {
      const pair = await seedPair(
        scenario,
        keyOf(scenario, 'cold'),
        `dm${RUN}c`
      )
      await fillers.join(pair.tokens.a ?? '')
      await fillers.join(pair.tokens.b ?? '')
    }
    await fillers.touch()
    coldStart.install()
  }, 1_800_000)

  afterAll(() => {
    coldStart.restore()
  })

  it.each(CHOSEN.map(scenario => [scenario.id, scenario.title, scenario]))(
    '%s. %s: the same room and the same m.direct as when every room is held',
    async (id, _title, scenario) => {
      const warm = warmSummaries.get(id)
      if (!warm) throw new Error(`the warm run of ${id} did not run`)
      const { broken, summary } = await run(scenario, 'cold')
      expect({ broken, summary }).toEqual({ broken: [], summary: warm })
    },
    600_000
  )
})

describe('the review of PR #1379 on a real Synapse', () => {
  interface Account {
    name: string
    id: string
    token: string
  }
  let seq = 0

  async function signUp(name: string): Promise<Account> {
    await registerUser(HOMESERVER, name, 'password')
    return {
      name,
      id: `@${name}:localhost`,
      token: await login(name, 'password')
    }
  }

  async function groupOfTwo(owner: Account, other: Account): Promise<string> {
    const { room_id: roomId } = (await call(
      'POST',
      '/_matrix/client/v3/createRoom',
      owner.token,
      { preset: 'private_chat', invite: [other.id] }
    )) as { room_id: string }
    await call(
      'POST',
      `/_matrix/client/v3/join/${enc(roomId)}`,
      other.token,
      {}
    )
    for (const from of [owner, other]) {
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${enc(roomId)}/send/m.room.message/r${RUN}${String(seq++)}`,
        from.token,
        { msgtype: 'm.text', body: 'hello' }
      )
    }
    return roomId
  }

  async function accountData(user: Account, type: string): Promise<Json> {
    return call(
      'GET',
      `/_matrix/client/v3/user/${enc(user.id)}/account_data/${type}`,
      user.token
    ).catch((): Json => ({}))
  }

  async function started(user: Account, rooms: string[]): Promise<ChatUser> {
    const chat = await startUser(user.name, { isNewDevice: true })
    await waitFor(() =>
      Promise.resolve(
        rooms.every(
          id => chat.chat.client.getRoom(id)?.getMyMembership() === 'join'
        )
      )
    )
    return chat
  }

  it('never takes an unnamed room of the user and a bot (@bot_) for a conversation: m.direct, the record and the room untouched', async () => {
    const alice = await signUp(`dm${RUN}rbota`)
    const bot = await signUp(`bot_${RUN}r`)
    const roomId = await groupOfTwo(alice, bot)
    const user = await started(alice, [roomId])
    try {
      await user.app.rooms.adoptConversation(roomId)

      await expect(
        user.app.rooms.fetchConversationOf(roomId)
      ).resolves.toBeNull()
      expect(await accountData(alice, EventType.Direct)).toEqual({})
      expect(
        await accountData(alice, 'app.twake.chat.direct_migrated')
      ).toEqual({})
      expect(await readJoined(alice.token)).toContain(roomId)
    } finally {
      user.chat.stop()
    }
  }, 120_000)

  it('lists both old groups of two in m.direct and records both when they are opened at the same time', async () => {
    const alice = await signUp(`dm${RUN}rracea`)
    const bob = await signUp(`dm${RUN}rraceb`)
    const carol = await signUp(`dm${RUN}rracec`)
    const withBob = await groupOfTwo(alice, bob)
    const withCarol = await groupOfTwo(alice, carol)
    const user = await started(alice, [withBob, withCarol])
    try {
      await Promise.all([
        user.app.rooms.adoptConversation(withBob),
        user.app.rooms.adoptConversation(withCarol)
      ])

      expect(await accountData(alice, EventType.Direct)).toEqual({
        [bob.id]: [withBob],
        [carol.id]: [withCarol]
      })
      expect(
        (await accountData(alice, 'app.twake.chat.direct_migrated')).added
      ).toEqual({ [withBob]: bob.id, [withCarol]: carol.id })
    } finally {
      user.chat.stop()
    }
  }, 120_000)

  async function startedCold(user: Account): Promise<ChatUser> {
    await fillers.create()
    await fillers.join(user.token)
    await fillers.touch()
    coldStart.install()
    coldStart.arm()
    return startUser(user.name, { isNewDevice: true })
  }

  it('never takes the room of a bot for a conversation either when it is opened as the page loads (cold)', async () => {
    const alice = await signUp(`dm${RUN}cbota`)
    const bot = await signUp(`bot_${RUN}c`)
    const roomId = await groupOfTwo(alice, bot)
    let user: ChatUser | null = null
    try {
      user = await startedCold(alice)
      const clicked = Date.now()
      await openCold(user.app.rooms.adoptConversation(roomId))
      const ms = Date.now() - clicked
      expect(ms).toBeGreaterThanOrEqual(HOLD_MS)
      coldStart.lift()
      if (process.env.DM_SCENARIOS_OUT) {
        appendFileSync(
          process.env.DM_SCENARIOS_OUT,
          `${JSON.stringify({ id: 'review-bot', mode: 'cold', ms })}\n`
        )
      }

      await expect(
        user.app.rooms.fetchConversationOf(roomId)
      ).resolves.toBeNull()
      expect(await accountData(alice, EventType.Direct)).toEqual({})
      expect(
        await accountData(alice, 'app.twake.chat.direct_migrated')
      ).toEqual({})
    } finally {
      coldStart.lift()
      coldStart.restore()
      user?.chat.stop()
    }
  }, 180_000)

  it('lists both old groups of two in m.direct and records both when they are opened at the same time as the page loads (cold)', async () => {
    const alice = await signUp(`dm${RUN}cracea`)
    const bob = await signUp(`dm${RUN}craceb`)
    const carol = await signUp(`dm${RUN}cracec`)
    const withBob = await groupOfTwo(alice, bob)
    const withCarol = await groupOfTwo(alice, carol)
    let user: ChatUser | null = null
    try {
      user = await startedCold(alice)
      const clicked = Date.now()
      await openCold(
        Promise.all([
          user.app.rooms.adoptConversation(withBob),
          user.app.rooms.adoptConversation(withCarol)
        ])
      )
      const ms = Date.now() - clicked
      expect(ms).toBeGreaterThanOrEqual(HOLD_MS)
      coldStart.lift()
      if (process.env.DM_SCENARIOS_OUT) {
        appendFileSync(
          process.env.DM_SCENARIOS_OUT,
          `${JSON.stringify({ id: 'review-race', mode: 'cold', ms })}\n`
        )
      }

      expect(await accountData(alice, EventType.Direct)).toEqual({
        [bob.id]: [withBob],
        [carol.id]: [withCarol]
      })
      expect(
        (await accountData(alice, 'app.twake.chat.direct_migrated')).added
      ).toEqual({ [withBob]: bob.id, [withCarol]: carol.id })
    } finally {
      coldStart.lift()
      coldStart.restore()
      user?.chat.stop()
    }
  }, 180_000)
})
