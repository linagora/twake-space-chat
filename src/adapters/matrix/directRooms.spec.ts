// The conversation with a person: every « write to X » button of the app ends
// in saveDirectRoom / fetchDirectRoomId, and must never make a second room
// when one with X already exists (bug seen on a real account, 2026-11-20).
import {
  createClient,
  Direction,
  EventType,
  type Filter,
  type MatrixClient,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { PAGE_ROOM_TYPE, VOICE_ROOM_TYPE } from '@/domain/extensions'

import { MatrixRoomManagement } from './MatrixRoomManagement'

const ME = '@alice:t'
const BOB = '@bob:t'
const CAROL = '@carol:t'
const DAY = 86_400_000
const NOW = Date.UTC(2026, 10, 20, 12)

type Membership = 'join' | 'invite' | 'leave'

/** A room as the sync gives it: real SDK room, state, then live timeline. */
interface Shape {
  id: string
  creator?: string
  /** Besides the user, joined. Default: Bob joined. */
  members?: Record<string, Membership>
  name?: string
  topic?: string
  /** The url of `m.room.avatar`. */
  avatar?: string
  /** The space of its `m.space.parent` link. */
  parent?: string
  /** The space of a removed link: `m.space.parent` with an empty content. */
  unlinkedFrom?: string
  /** A space: its `m.space.child` links, child room id to content (`{}`: removed). */
  children?: Record<string, object>
  /** `m.room.join_rules`. Default: `invite`; null: no such event (the spec reads invite). */
  joinRule?: string | null
  /** The `type` of `m.room.create` (space, voice room, broadcast). */
  type?: string
  /**
   * `m.room.history_visibility`. Default: none in the sync, `shared` in the
   * history; null: no such event (the spec reads shared).
   */
  historyVisibility?: string | null
  /**
   * `room_version` of `m.room.create`. Default `10`: its content names the
   * `creator`; from `11` on only its sender says who made the room.
   */
  roomVersion?: string
  /** When the room was made: its state events stand in the timeline then. */
  createdAt?: number
  /** Times of its `m.room.message`. */
  messages?: number[]
  /** Times of its `m.room.encrypted`. */
  encrypted?: number[]
  /** Sliding sync with lazy members: the other one known by the summary. */
  summary?: { heroes: string[]; joined: number }
  /** The membership of the user (the sync sets it). Default: joined. */
  mine?: Membership
  /** Who invited the user with `is_direct`, read on her join (its unsigned). */
  invitedBy?: string
  /**
   * The invitation of the other one, among the first events of its history,
   * carried `is_direct` (the server keeps it; the state of the sync no longer
   * shows it once a member renamed: case 10p).
   */
  isDirectInHistory?: boolean
  /** Events only the server holds: past the window of the sync, before it. */
  older?: { type: string; content: object; stateKey?: string }[]
  /** `/messages` of this room is refused. */
  historyFails?: boolean
}

/** The account data that keeps what the app changed, to undo it (rule 3). */
const RECORD = 'app.twake.chat.direct_migrated'

type Raw = Record<string, unknown> & { type: string }

/**
 * The history the server answers on `/messages`, oldest first: the events
 * Synapse writes for a new room (create, creator join, power levels, join
 * rules, history visibility, guest access, the marks, the invitation, the
 * join), then the events past the sync window, then those of the sync.
 */
function historyOf(shape: Shape): Raw[] {
  const {
    id,
    creator = ME,
    members = { [BOB]: 'join' },
    createdAt = NOW - 30 * DAY
  } = shape
  let n = 0
  const raw = (
    type: string,
    sender: string,
    content: object,
    stateKey?: string
  ): Raw => ({
    type,
    sender,
    content,
    ...(stateKey !== undefined && { state_key: stateKey }),
    event_id: `$h${id.slice(1, -2)}${String((n += 1))}`,
    room_id: id,
    origin_server_ts: createdAt + n
  })
  const others = [ME, ...Object.keys(members)].filter(user => user !== creator)
  const marks: Raw[] = [
    shape.name === undefined
      ? null
      : raw(EventType.RoomName, creator, { name: shape.name }, ''),
    shape.topic
      ? raw(EventType.RoomTopic, creator, { topic: shape.topic }, '')
      : null,
    shape.avatar
      ? raw(EventType.RoomAvatar, creator, { url: shape.avatar }, '')
      : null,
    shape.parent
      ? raw(EventType.SpaceParent, creator, { via: ['t'] }, shape.parent)
      : null,
    ...Object.entries(shape.children ?? {}).map(([child, content]) =>
      raw(EventType.SpaceChild, creator, content, child)
    )
  ].filter((event): event is Raw => event !== null)
  const membership = (user: string): string =>
    user === ME ? (shape.mine ?? 'join') : (members[user] ?? 'join')
  const talk = [
    ...(shape.messages ?? []).map(ts => ({ ts, type: EventType.RoomMessage })),
    ...(shape.encrypted ?? []).map(ts => ({
      ts,
      type: EventType.RoomMessageEncrypted
    }))
  ].sort((a, b) => a.ts - b.ts)
  return [
    raw(EventType.RoomCreate, creator, createContent(shape, creator), ''),
    raw(EventType.RoomMember, creator, { membership: 'join' }, creator),
    raw(EventType.RoomPowerLevels, creator, { users: { [creator]: 100 } }, ''),
    ...(shape.joinRule === null
      ? []
      : [
          raw(
            EventType.RoomJoinRules,
            creator,
            { join_rule: shape.joinRule ?? 'invite' },
            ''
          )
        ]),
    ...(shape.historyVisibility === null
      ? []
      : [
          raw(
            EventType.RoomHistoryVisibility,
            creator,
            { history_visibility: shape.historyVisibility ?? 'shared' },
            ''
          )
        ]),
    raw(EventType.RoomGuestAccess, creator, { guest_access: 'forbidden' }, ''),
    ...marks,
    ...others.flatMap(user => [
      raw(
        EventType.RoomMember,
        creator,
        {
          membership: 'invite',
          ...(shape.isDirectInHistory && { is_direct: true })
        },
        user
      ),
      ...(membership(user) === 'invite'
        ? []
        : [raw(EventType.RoomMember, user, { membership: 'join' }, user)]),
      ...(membership(user) === 'leave'
        ? [raw(EventType.RoomMember, user, { membership: 'leave' }, user)]
        : [])
    ]),
    ...(shape.older ?? []).map(event =>
      raw(event.type, BOB, event.content, event.stateKey)
    ),
    ...talk.map(({ ts, type }) => ({
      ...raw(
        type,
        BOB,
        type === EventType.RoomMessage
          ? { msgtype: 'm.text', body: 'hi' }
          : { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'x' }
      ),
      origin_server_ts: ts
    }))
  ]
}

/** The content of `m.room.create`: `creator` only before room version 11. */
function createContent(shape: Shape, creator: string): object {
  const version = shape.roomVersion ?? '10'
  return {
    ...(Number(version) < 11 && { creator }),
    room_version: version,
    ...(shape.type && { type: shape.type })
  }
}

/** A type of a filter: an exact type, or a prefix ending with `*` (spec). */
const matchesType = (pattern: string, type: string): boolean =>
  pattern.endsWith('*')
    ? type.startsWith(pattern.slice(0, -1))
    : pattern === type

/**
 * `/messages` as the server answers it: from the first event (`dir=f`) or
 * the last (`dir=b`) without `from`, `limit` events of the room filtered by
 * the `types` / `not_types` of the timeline filter, `end` while more remain.
 */
function serveMessages(
  shapes: Shape[],
  roomId: string,
  from: string | null,
  limit: number,
  dir: Direction,
  filter?: Filter
): { start: string; end?: string; chunk: Raw[] } {
  const shape = shapes.find(entry => entry.id === roomId)
  if (!shape || shape.historyFails) {
    throw new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
  }
  const timeline = filter?.getDefinition().room?.timeline ?? {}
  const kept = historyOf(shape).filter(
    event =>
      (!timeline.types ||
        timeline.types.some(type => matchesType(type, event.type))) &&
      !(timeline.not_types ?? []).some(type => matchesType(type, event.type))
  )
  const ordered = dir === Direction.Backward ? kept.reverse() : kept
  const start = from ? Number(from.slice(1)) : 0
  const chunk = ordered.slice(start, start + limit)
  const next = start + chunk.length
  // Synapse says more remain when it fetched twice the limit: always for a
  // limit of 0, which answers its own token back (synapse/storage/databases/
  // main/stream.py, `limited = len(fetched_rows) >= requested_limit`)
  return {
    start: `t${String(start)}`,
    ...((next < ordered.length || limit === 0) && { end: `t${String(next)}` }),
    chunk
  }
}

async function makeRoom(
  client: ReturnType<typeof createClient>,
  shape: Shape
): Promise<Room> {
  const {
    id,
    creator = ME,
    members = { [BOB]: 'join' },
    createdAt = NOW - 30 * DAY,
    joinRule = 'invite'
  } = shape
  const room = new Room(id, client, ME)
  let n = 0
  const event = (
    type: string,
    ts: number,
    content: object,
    sender: string,
    stateKey?: string,
    unsigned?: object
  ): MatrixEvent =>
    new MatrixEvent({
      type,
      ...(stateKey !== undefined && { state_key: stateKey }),
      ...(unsigned && { unsigned }),
      sender,
      event_id: `$${id.slice(1, -2)}${String((n += 1))}`,
      room_id: id,
      origin_server_ts: ts,
      content
    })
  // The marks of a group (D679, class B), each set only when the shape has it
  const marks: [string, object | undefined, string?][] = [
    [
      EventType.RoomName,
      shape.name === undefined ? undefined : { name: shape.name }
    ],
    [EventType.RoomTopic, shape.topic ? { topic: shape.topic } : undefined],
    [EventType.RoomAvatar, shape.avatar ? { url: shape.avatar } : undefined],
    [
      EventType.SpaceParent,
      shape.parent ? { via: ['t'] } : undefined,
      shape.parent
    ],
    [
      EventType.SpaceParent,
      shape.unlinkedFrom ? {} : undefined,
      shape.unlinkedFrom
    ],
    [
      EventType.RoomJoinRules,
      joinRule === null ? undefined : { join_rule: joinRule }
    ],
    [
      EventType.RoomHistoryVisibility,
      shape.historyVisibility
        ? { history_visibility: shape.historyVisibility }
        : undefined
    ],
    ...Object.entries(shape.children ?? {}).map(
      ([child, content]): [string, object, string] => [
        EventType.SpaceChild,
        content,
        child
      ]
    )
  ]
  // Synapse gives no prev_content / prev_sender on these joins: no is_direct
  // can be read from them
  const state = [
    event(
      EventType.RoomCreate,
      createdAt,
      createContent(shape, creator),
      creator,
      ''
    ),
    event(
      EventType.RoomMember,
      createdAt,
      { membership: shape.mine ?? 'join' },
      shape.mine === 'invite' ? creator : ME,
      ME,
      shape.invitedBy === undefined
        ? undefined
        : {
            prev_content: { membership: 'invite', is_direct: true },
            prev_sender: shape.invitedBy
          }
    ),
    ...Object.entries(members).map(([userId, membership]) =>
      event(
        EventType.RoomMember,
        createdAt,
        { membership },
        membership === 'invite' ? creator : userId,
        userId
      )
    ),
    ...marks.flatMap(([type, content, stateKey = '']) =>
      content ? [event(type, createdAt, content, creator, stateKey)] : []
    )
  ]
  await room.addLiveEvents(state, { addToState: true })
  const talk = [
    ...(shape.messages ?? []).map(ts =>
      event(EventType.RoomMessage, ts, { msgtype: 'm.text', body: 'hi' }, BOB)
    ),
    ...(shape.encrypted ?? []).map(ts =>
      event(
        EventType.RoomMessageEncrypted,
        ts,
        { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'x' },
        BOB
      )
    )
  ].sort((a, b) => a.getTs() - b.getTs())
  await room.addLiveEvents(talk, { addToState: false })
  if (shape.summary) {
    // What the sliding sync of the SDK calls with heroes and counts
    room.setMSC4186SummaryData(
      shape.summary.heroes.map(userId => ({ user_id: userId })),
      shape.summary.joined,
      0
    )
  }
  room.updateMyMembership(shape.mine ?? 'join')
  room.recalculate()
  return room
}

/**
 * The adapter as the session starts it, given the listener of the well-known
 * when there is one (the review of PR #1379: the listener is no person).
 */
const RoomManagement = MatrixRoomManagement as new (
  client: MatrixClient,
  options?: {
    suggestionsUserId?: string | null
    sideServiceUserId?: string | null
  }
) => MatrixRoomManagement

/**
 * The account of Alice: these rooms loaded by the sync, `direct` her local
 * `m.direct`, `server` what the homeserver answers when asked.
 */
async function account(
  shapes: Shape[],
  direct?: Record<string, string[]>,
  server: {
    direct?: Record<string, string[]>
    joined?: string[]
    /** The question that fails: the server copy of m.direct, or the joined rooms. */
    fails?: 'direct' | 'joined'
    /** The record of rule 3 already there, on the server and synced. */
    migrated?: object
    /** `suggestions_user_id` of the well-known: the listener (D74). */
    listener?: string
    /** `side_service.user_id` of the well-known (invited when a call starts). */
    sideService?: string
  } = {}
): Promise<{
  rooms: MatrixRoomManagement
  /** `/messages` asked of the server. */
  history: jest.SpyInstance
  create: jest.SpyInstance
  save: jest.SpyInstance
  invite: jest.SpyInstance
  leave: jest.SpyInstance
  forget: jest.SpyInstance
  /** The account data the server holds now, by type. */
  stored: (type: string) => unknown
}> {
  const fake = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME,
    // Any request the spec does not fake fails at once
    fetchFn: () => Promise.reject(new Error('not faked'))
  })
  const loaded = await Promise.all(shapes.map(shape => makeRoom(fake, shape)))
  const byId = new Map(loaded.map(room => [room.roomId, room]))
  jest.spyOn(fake, 'getRooms').mockReturnValue(loaded)
  jest
    .spyOn(fake, 'getRoom')
    .mockImplementation(roomId => byId.get(roomId ?? '') ?? null)
  // What the sync brought: stays as it was until the next sync
  const synced = new Map<string, object | undefined>([
    [EventType.Direct, direct],
    [RECORD, server.migrated]
  ])
  jest.spyOn(fake, 'getAccountData').mockImplementation(type => {
    const content = synced.get(type)
    return content ? new MatrixEvent({ type, content }) : undefined
  })
  const down = new MatrixError({ errcode: 'M_UNKNOWN' }, 502)
  // What the server holds: every write lands there
  const onServer = new Map<string, unknown>([
    [EventType.Direct, server.direct ?? direct ?? null],
    [RECORD, server.migrated ?? null]
  ])
  // One account data request at a time, each answered at a later turn of
  // the event loop, as a server does: two flows started together both read
  // before either writes
  let turn: Promise<unknown> = Promise.resolve()
  const serve = <T>(answer: () => Promise<T>): Promise<T> => {
    const served = turn
      .then(() => new Promise(resolve => setTimeout(resolve, 0)))
      .then(answer)
    turn = served.catch(() => undefined)
    return served
  }
  jest
    .spyOn(fake, 'getAccountDataFromServer')
    .mockImplementation(type =>
      serve(() =>
        server.fails === 'direct' && type === EventType.Direct
          ? Promise.reject(down)
          : Promise.resolve((onServer.get(type) ?? null) as never)
      )
    )
  // A room the user is only invited to is not joined, on the server either
  const joined = new Set(
    server.joined ??
      shapes
        .filter(shape => (shape.mine ?? 'join') === 'join')
        .map(shape => shape.id)
  )
  const askJoined = jest.spyOn(fake, 'getJoinedRooms')
  if (server.fails === 'joined') askJoined.mockRejectedValue(down)
  else
    askJoined.mockImplementation(() =>
      Promise.resolve({ joined_rooms: [...joined] })
    )
  const history = jest
    .spyOn(fake, 'createMessagesRequest')
    .mockImplementation((roomId, from, limit = 30, dir, filter) =>
      Promise.resolve().then(
        () => serveMessages(shapes, roomId, from, limit, dir, filter) as never
      )
    )
  const create = jest
    .spyOn(fake, 'createRoom')
    .mockResolvedValue({ room_id: '!new:t' })
  const save = jest
    .spyOn(fake, 'setAccountData')
    .mockImplementation((type, content) =>
      serve(() => {
        onServer.set(type, content)
        return Promise.resolve({})
      })
    )
  const invite = jest.spyOn(fake, 'invite').mockResolvedValue({})
  const leave = jest.spyOn(fake, 'leave').mockImplementation(roomId => {
    joined.delete(roomId)
    return Promise.resolve({})
  })
  const forget = jest.spyOn(fake, 'forget').mockResolvedValue({})
  jest.spyOn(fake, 'getProfileInfo').mockResolvedValue({})
  return {
    rooms: new RoomManagement(fake, {
      suggestionsUserId: server.listener ?? null,
      sideServiceUserId: server.sideService ?? null
    }),
    history,
    create,
    save,
    invite,
    leave,
    forget,
    stored: type => onServer.get(type)
  }
}

/** The contents of every write of this account data, in order. */
function writesOf(save: jest.SpyInstance, type: string): unknown[] {
  return save.mock.calls
    .filter(([written]) => written === type)
    .map(([, content]) => content as unknown)
}

/**
 * No room left nor forgotten: an empty duplicate stays joined, hidden from
 * the list while empty, since the person may still write there from a
 * client that has not moved (Clément, 2026-11-20, evening).
 */
function expectNothingLeft(
  leave: jest.SpyInstance,
  forget: jest.SpyInstance
): void {
  expect(leave).not.toHaveBeenCalled()
  expect(forget).not.toHaveBeenCalled()
}

/** A space the user is in, of her and Carol, that lists this room as its child. */
function spaceListing(childId: string, content: object): Shape {
  return {
    id: '!space:t',
    type: 'm.space',
    name: 'Team',
    members: { [CAROL]: 'join' },
    children: { [childId]: content }
  }
}

/** Every room the user's writes of m.direct listed, whoever under. */
function listedInDirect(save: jest.SpyInstance): string[] {
  return save.mock.calls
    .filter(([type]) => type === EventType.Direct)
    .flatMap(([, content]) =>
      Object.values(content as Record<string, string[]>).flat()
    )
}

/** The rooms of the real account, 2026-11-20 (see the notes of the bug). */
const ROOM_A: Shape = { id: '!rooma:t', createdAt: NOW - 7 * DAY }
const ROOM_B: Shape = {
  id: '!roomb:t',
  createdAt: NOW - 230 * DAY,
  messages: [NOW - 40 * DAY, NOW - 10 * DAY]
}
const ROOM_C: Shape = {
  id: '!roomc:t',
  creator: BOB,
  createdAt: NOW - 60 * DAY,
  messages: [NOW - 2 * DAY, NOW - 3_600_000]
}
const ROOM_D: Shape = {
  id: '!roomd:t',
  name: 'test notifications',
  messages: [NOW - 60_000]
}
const ROOM_E: Shape = {
  id: '!roome:t',
  name: 'encrypted notifications',
  encrypted: [NOW - 30_000]
}
const IN_DIRECT = { [BOB]: ['!rooma:t'] }

describe('the conversation with a person (saveDirectRoom, fetchDirectRoomId)', () => {
  it('opens the room of two with the latest message, never an empty one of m.direct nor a named group (real account)', async () => {
    const orders = [
      [ROOM_C, ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      [ROOM_E, ROOM_D, ROOM_A, ROOM_B, ROOM_C]
    ]

    for (const order of orders) {
      const { rooms, create } = await account(order, IN_DIRECT)

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!roomc:t'
      })
      expect(create).not.toHaveBeenCalled()
    }
  })

  it('reads that same room as the conversation with them, without making one', async () => {
    const { rooms, create } = await account(
      [ROOM_C, ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      IN_DIRECT
    )

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room with messages missing from m.direct before the empty one m.direct lists', async () => {
    const { rooms, create } = await account(
      [ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomb:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomb:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room of m.direct with the latest message, wherever m.direct and the sync list it, and leaves m.direct as it is', async () => {
    const latest: Shape = { id: '!latest:t', messages: [NOW - DAY] }
    const older: Shape = { id: '!older:t', messages: [NOW - 5 * DAY] }
    const empty: Shape = { id: '!empty:t', createdAt: NOW - 3_600_000 }
    const orders = [
      [latest, older, empty],
      [empty, older, latest]
    ]

    for (const order of orders) {
      const { rooms, save } = await account(order, {
        [BOB]: order.map(shape => shape.id)
      })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!latest:t'
      })
      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!latest:t')
      // The empty one stays, joined and in m.direct: nothing to write, nor
      // to record (rule 3)
      expect(writesOf(save, EventType.Direct)).toEqual([])
      expect(writesOf(save, RECORD)).toEqual([])
    }
  })

  // Flagged first (D679 migrated m.direct to the canonical room; an archived
  // pair stays a group of two and must not take over with a later message)

  it('opens the room of m.direct that has a message before a newer unnamed room of two', async () => {
    const flagged: Shape = {
      id: '!flagged:t',
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const archived: Shape = { id: '!archived:t', messages: [NOW - 60_000] }
    const orders = [
      [flagged, archived],
      [archived, flagged]
    ]

    for (const order of orders) {
      const { rooms, create } = await account(order, {
        [BOB]: ['!flagged:t']
      })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!flagged:t'
      })
      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!flagged:t')
      expect(create).not.toHaveBeenCalled()
    }
  })

  it('opens the room of a readable is_direct invitation that has a message before a newer unnamed room of two', async () => {
    const invited: Shape = {
      id: '!invited:t',
      creator: BOB,
      invitedBy: BOB,
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const archived: Shape = { id: '!archived:t', messages: [NOW - 60_000] }

    const { rooms, create } = await account([archived, invited])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!invited:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!invited:t')
    expect(create).not.toHaveBeenCalled()
  })

  it.each<[string, Partial<Shape>]>([
    ['empty', {}],
    ['with a message at the same time', { messages: [NOW - DAY] }]
  ])(
    'opens the first room m.direct lists (the oldest) when two of its rooms are %s, whatever the sync order',
    async (_, talk) => {
      const first: Shape = { id: '!first:t', ...talk }
      const second: Shape = { id: '!second:t', ...talk }

      for (const listed of [
        ['!first:t', '!second:t'],
        ['!second:t', '!first:t']
      ]) {
        for (const order of [
          [first, second],
          [second, first]
        ]) {
          const { rooms, create } = await account(order, { [BOB]: listed })

          await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
            ok: true,
            roomId: listed[0]
          })
          await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe(listed[0])
          expect(create).not.toHaveBeenCalled()
        }
      }
    }
  )

  it('opens an unnamed room of two whose space link was removed (an m.space.parent with an empty content)', async () => {
    const { rooms, create } = await account([
      { id: '!unlinked:t', unlinkedFrom: '!space:t', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!unlinked:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!unlinked:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens an unnamed room of two whose child link in a space was removed (an m.space.child with an empty content)', async () => {
    const { rooms, create } = await account([
      { id: '!unlisted:t', messages: [NOW - DAY] },
      spaceListing('!unlisted:t', {})
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!unlisted:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!unlisted:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('still finds the room with them when m.direct also lists a room the sync has not loaded (an old one they left)', async () => {
    const { rooms, create } = await account([ROOM_C], {
      [BOB]: ['!old:t', '!roomc:t']
    })

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('counts an encrypted message as a message', async () => {
    const secret: Shape = { id: '!secret:t', encrypted: [NOW - 3_600_000] }
    const clear: Shape = { id: '!clear:t', messages: [NOW - 2 * DAY] }
    const { rooms } = await account([secret, clear], {
      [BOB]: ['!secret:t', '!clear:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!secret:t'
    })
  })

  it('opens an unnamed room of two they made without is_direct', async () => {
    const { rooms, create } = await account([ROOM_C])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('takes an empty room name for no name', async () => {
    const { rooms, create } = await account([
      { id: '!blank:t', name: '', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!blank:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room of two whose other member is known by the summary alone (lazy members)', async () => {
    const { rooms, create } = await account([
      {
        id: '!lazy:t',
        members: {},
        // No message of Bob: his member event would come with it
        summary: { heroes: [BOB], joined: 2 }
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!lazy:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room of two where they are invited and have not joined yet', async () => {
    const { rooms, create } = await account([
      { id: '!asked:t', members: { [BOB]: 'invite' } }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!asked:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room where they still are before a later one they left, without asking them back', async () => {
    const left: Shape = {
      id: '!left:t',
      members: { [BOB]: 'leave' },
      messages: [NOW - 60_000]
    }
    const { rooms, create, invite } = await account([left, ROOM_C], {
      [BOB]: ['!left:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(invite).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  // The click writes what it opens (Clément, 2026-11-20): little by little the
  // old rooms of two become the conversations every client reads

  it('lists the room of two it opens in m.direct under them, after their other rooms, the server copy kept', async () => {
    const { rooms, save } = await account(
      [ROOM_A, ROOM_C],
      { [CAROL]: ['!carolroom:t'], [BOB]: ['!rooma:t'] },
      {
        // A conversation another device listed, not synced here yet
        direct: {
          [CAROL]: ['!carolroom:t'],
          '@dave:t': ['!daveroom:t'],
          [BOB]: ['!rooma:t']
        }
      }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    // One write of m.direct; rule 3 writes its record beside it
    expect(writesOf(save, EventType.Direct)).toEqual([
      {
        [CAROL]: ['!carolroom:t'],
        '@dave:t': ['!daveroom:t'],
        [BOB]: ['!rooma:t', '!roomc:t']
      }
    ])
  })

  it('lists the room of their is_direct invitation it opens in m.direct when it has no entry for them', async () => {
    const { rooms, save } = await account(
      [{ id: '!bobdm:t', creator: BOB, invitedBy: BOB, messages: [NOW - DAY] }],
      { [CAROL]: ['!carolroom:t'] }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    expect(save).toHaveBeenCalledWith(EventType.Direct, {
      [CAROL]: ['!carolroom:t'],
      [BOB]: ['!bobdm:t']
    })
  })

  it('writes nothing to m.direct when it already lists the room it opens under them', async () => {
    const { rooms, save } = await account([ROOM_A, ROOM_C], {
      [BOB]: ['!rooma:t', '!roomc:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    // The empty room A stays, joined and in m.direct, hidden by the list
    expect(writesOf(save, EventType.Direct)).toEqual([])
  })

  it('opens the room anyway when listing it in m.direct fails', async () => {
    const { rooms, save, create } = await account([ROOM_A, ROOM_C], IN_DIRECT)
    save.mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room anyway when the server copy of m.direct cannot be read for the write', async () => {
    const { rooms, create } = await account([ROOM_A, ROOM_C], IN_DIRECT, {
      fails: 'direct'
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('only reads when asked which room is the conversation (fetchDirectRoomId writes nothing)', async () => {
    const { rooms, save, create, invite } = await account(
      [ROOM_A, ROOM_C],
      IN_DIRECT
    )

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    expect(save).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(invite).not.toHaveBeenCalled()
  })

  it('takes a room of two with no join rule for invite-only, the default of the spec', async () => {
    const { rooms, create } = await account([
      { id: '!norule:t', joinRule: null, messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!norule:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens their room of an is_direct invitation that m.direct lacks, even named', async () => {
    const { rooms, create } = await account([
      {
        id: '!bobdm:t',
        creator: BOB,
        invitedBy: BOB,
        name: 'Bob',
        messages: [NOW - DAY]
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!bobdm:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('never opens the is_direct conversation of someone else for them, even with a later message', async () => {
    const { rooms } = await account([
      {
        id: '!caroldm:t',
        creator: CAROL,
        invitedBy: CAROL,
        members: { [CAROL]: 'join' },
        messages: [NOW - 60_000]
      },
      {
        id: '!bobdm:t',
        creator: BOB,
        invitedBy: BOB,
        name: 'Bob',
        messages: [NOW - DAY]
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!bobdm:t')
  })

  it('asks them back into their is_direct room when m.direct has no entry for them, and lists it there (D357)', async () => {
    const { rooms, create, invite, save } = await account(
      [
        {
          id: '!bobdm:t',
          creator: BOB,
          invitedBy: BOB,
          members: { [BOB]: 'leave' },
          messages: [NOW - DAY]
        }
      ],
      { [CAROL]: ['!carolroom:t'] }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    expect(invite).toHaveBeenCalledWith('!bobdm:t', BOB)
    expect(save).toHaveBeenCalledWith(EventType.Direct, {
      [CAROL]: ['!carolroom:t'],
      [BOB]: ['!bobdm:t']
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('asks the server before making a room: a joined room of its m.direct the sync has not loaded is opened', async () => {
    const { rooms, create } = await account([], undefined, {
      direct: { [BOB]: ['!far:t'] },
      joined: ['!other:t', '!far:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!far:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  // Guards against a rule wider than the need: green before the fix too

  it('never opens a named room of two: with only those, a new room is made', async () => {
    const { rooms, create } = await account([ROOM_D, ROOM_E])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  it.each([
    ['a space', 'm.space'],
    ['a voice room', VOICE_ROOM_TYPE],
    ['a broadcast', PAGE_ROOM_TYPE]
  ])('never opens %s of two', async (_, type) => {
    const { rooms, create } = await account([
      { id: '!typed:t', type, messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  // The other marks of a group (D679, class B): red until the rule checks them
  it.each<[string, Partial<Shape>]>([
    ['a topic', { topic: 'Plans for Q1' }],
    ['an avatar', { avatar: 'mxc://t/picture' }],
    ['a link to a space', { parent: '!space:t' }],
    ['the join rule public', { joinRule: 'public' }],
    ['the join rule knock', { joinRule: 'knock' }],
    [
      'the join rule restricted (members of a space)',
      { joinRule: 'restricted' }
    ]
  ])(
    'never opens an unnamed room of two with %s: a new room is made',
    async (_, mark) => {
      const { rooms, create } = await account([
        { id: '!group:t', messages: [NOW - DAY], ...mark }
      ])

      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!new:t'
      })
      expect(create).toHaveBeenCalled()
    }
  )

  // A channel of a space, listed by the space alone (no m.space.parent in the
  // room, as older clients made them): Clément, 2026-11-20, case 13d
  it('never opens an unnamed room of two that a space lists as its child: a new room is made, and m.direct never lists the channel', async () => {
    const { rooms, create, save } = await account([
      { id: '!childonly:t', messages: [NOW - DAY] },
      spaceListing('!childonly:t', { via: ['t'] })
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
    expect(listedInDirect(save)).not.toContain('!childonly:t')
  })

  it('opens their unnamed room of two over a newer one a space lists as its child', async () => {
    const { rooms, create, save } = await account([
      { id: '!group:t', messages: [NOW - 10 * DAY] },
      { id: '!childonly:t', messages: [NOW - 60_000] },
      spaceListing('!childonly:t', { via: ['t'] })
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!group:t')
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!group:t'
    })
    expect(create).not.toHaveBeenCalled()
    expect(listedInDirect(save)).not.toContain('!childonly:t')
  })

  it('never opens an unnamed room of three, nor a room of two with someone else', async () => {
    const { rooms, create } = await account([
      {
        id: '!three:t',
        members: { [BOB]: 'join', [CAROL]: 'join' },
        messages: [NOW - DAY]
      },
      { id: '!carol:t', members: { [CAROL]: 'join' }, messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  it('never opens a room of two the user is only invited to', async () => {
    const { rooms } = await account([
      { id: '!pending:t', creator: BOB, mine: 'invite', messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.not.toEqual({
      ok: true,
      roomId: '!pending:t'
    })
  })

  it('makes a room when the server lists only rooms the user left', async () => {
    const { rooms, create } = await account([], undefined, {
      direct: { [BOB]: ['!gone:t'] },
      joined: []
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })
})

describe('a new conversation with a person (saveDirectRoom)', () => {
  /** What the room was asked to be made with. */
  function madeWith(create: jest.SpyInstance): {
    is_direct?: boolean
    invite?: string[]
    power_level_content_override?: { events?: Record<string, number> }
    initial_state?: { type: string }[]
  } {
    expect(create).toHaveBeenCalledTimes(1)
    return (create.mock.calls[0] as [object])[0]
  }

  it('invites the person to a room marked direct, so their client reads it as the conversation', async () => {
    const { rooms, create } = await account([])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    const options = madeWith(create)
    expect(options.is_direct).toBe(true)
    expect(options.invite).toEqual([BOB])
  })

  it('lets either of the two start a call in it (D25)', async () => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB)

    expect(
      madeWith(create).power_level_content_override?.events?.[
        'org.matrix.msc3401.call.member'
      ]
    ).toBe(0)
  })

  it.each([
    ['no choice', undefined],
    ['the clear asked', { isEncrypted: false }]
  ])('starts in the clear with %s (D203)', async (_, options) => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB, options)

    expect(
      (madeWith(create).initial_state ?? []).map(event => event.type)
    ).not.toContain(EventType.RoomEncryption)
  })

  it('is encrypted from the start when asked (D203)', async () => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB, { isEncrypted: true })

    expect(
      (madeWith(create).initial_state ?? []).map(event => event.type)
    ).toContain(EventType.RoomEncryption)
  })

  it('answers an error when the room cannot be made, and lists nothing in m.direct', async () => {
    const { rooms, create, save } = await account([])
    create.mockRejectedValue(
      new MatrixError({ errcode: 'M_FORBIDDEN', error: 'no' }, 403)
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(save).not.toHaveBeenCalled()
  })

  it.each([
    ['its copy of m.direct', 'direct' as const],
    ['the rooms the user joined', 'joined' as const]
  ])(
    'answers an error and makes no room when the server cannot tell %s (D758)',
    async (_, fails) => {
      const { rooms, create } = await account([], undefined, { fails })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(create).not.toHaveBeenCalled()
    }
  )
})

// Old groups of two become the conversation little by little, never losing
// a message, and the list ends with one direct room per person (Clément,
// 2026-11-20, PR #1379: rules 1 to 5)

/** The case of the real account (case 5): an empty DM of m.direct, the old group beside it. */
const GROUP: Shape = {
  id: '!grp:t',
  createdAt: NOW - 200 * DAY,
  messages: [NOW - 5 * DAY, NOW - DAY]
}
const EMPTY_DM: Shape = {
  id: '!emptydm:t',
  isDirectInHistory: true,
  createdAt: NOW - 7 * DAY
}
const EMPTY_IN_DIRECT = { [BOB]: ['!emptydm:t'] }

/** The record of rule 3 the server holds now. */
function recordOf(stored: (type: string) => unknown): {
  added?: Record<string, string>
  left?: Record<string, string>
} {
  return stored(RECORD) ?? {}
}

describe('the original invitation read in the history (rule 1, case 10p)', () => {
  it.each([
    ['they invited the user', BOB],
    ['the user invited them', ME]
  ])(
    'opens the older room whose first events hold their is_direct invitation (%s) over a newer group of two, when no room of m.direct has a message',
    async (_, creator) => {
      const dm: Shape = {
        id: '!dm:t',
        creator,
        isDirectInHistory: true,
        createdAt: NOW - 120 * DAY,
        messages: [NOW - 90 * DAY]
      }
      const group: Shape = { id: '!grp:t', messages: [NOW - DAY] }
      // m.direct lost the room on this side, and the renames hid the invitation
      const { rooms, create, save } = await account([group, dm], {
        [CAROL]: ['!carolroom:t']
      })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!dm:t'
      })
      expect(listedInDirect(save)).toContain('!dm:t')
      expect(listedInDirect(save)).not.toContain('!grp:t')
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('opens the newer group of two when the first events of the older room hold a plain invitation', async () => {
    const plain: Shape = {
      id: '!plain:t',
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const { rooms } = await account([
      plain,
      { id: '!grp:t', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
  })

  it('keeps the room of m.direct that has a message before a newer room whose history holds an is_direct invitation', async () => {
    const flagged: Shape = {
      id: '!flagged:t',
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const older: Shape = {
      id: '!older:t',
      isDirectInHistory: true,
      messages: [NOW - DAY]
    }
    const { rooms } = await account([older, flagged], { [BOB]: ['!flagged:t'] })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!flagged:t'
    })
  })

  it('still opens a room when the history of the older room cannot be read', async () => {
    const unread: Shape = {
      id: '!unread:t',
      isDirectInHistory: true,
      historyFails: true,
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const { rooms, create } = await account([
      unread,
      { id: '!grp:t', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expect(create).not.toHaveBeenCalled()
  })
})

// Clément, 2026-11-20 (evening), reverses the leave of D772: an empty
// duplicate is hidden by the list while empty, never left, for the person may
// still write there from a client that has not moved
describe('the empty duplicates of the conversation, kept (rule 2)', () => {
  it('keeps the empty room m.direct lists for them, joined and in m.direct beside the room opened, which holds messages (case 5)', async () => {
    const { rooms, leave, forget, stored } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expectNothingLeft(leave, forget)
    expect(
      [
        ...((stored(EventType.Direct) as Record<string, string[]>)[BOB] ?? [])
      ].sort()
    ).toEqual(['!emptydm:t', '!grp:t'])
  })

  it('keeps every empty room m.direct lists for them', async () => {
    const second: Shape = { id: '!emptydm2:t', createdAt: NOW - 3 * DAY }
    const { rooms, leave, forget } = await account([EMPTY_DM, second, GROUP], {
      [BOB]: ['!emptydm:t', '!grp:t', '!emptydm2:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expectNothingLeft(leave, forget)
  })

  // The sync holds 20 events: a room empty there may hold a message further back
  it.each<[string, { type: string; content: object; stateKey?: string }]>([
    [
      'a message',
      { type: 'm.room.message', content: { msgtype: 'm.text', body: 'old' } }
    ],
    [
      'an encrypted message',
      {
        type: 'm.room.encrypted',
        content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'x' }
      }
    ],
    [
      'a sticker',
      {
        type: 'm.sticker',
        content: { body: 'cat', url: 'mxc://t/cat', info: {} }
      }
    ],
    [
      'a poll',
      {
        type: 'org.matrix.msc3381.poll.start',
        content: {
          'org.matrix.msc3381.poll.start': { question: {}, answers: [] }
        }
      }
    ],
    [
      'a poll under its stable name',
      {
        type: 'm.poll.start',
        content: { 'm.poll': { question: {}, answers: [] } }
      }
    ],
    [
      'a call',
      {
        type: 'm.call.invite',
        content: { call_id: 'c', version: '1', lifetime: 60_000 }
      }
    ],
    [
      'a ring of a call',
      {
        type: 'org.matrix.msc4075.rtc.notification',
        content: { notification_type: 'ring', 'm.mentions': { user_ids: [ME] } }
      }
    ]
  ])(
    'keeps the room m.direct lists for them whose only %s lies before the window of the sync',
    async (_, event) => {
      const { rooms, leave } = await account(
        [{ ...EMPTY_DM, older: [event] }, GROUP],
        EMPTY_IN_DIRECT
      )

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!grp:t'
      })
      expect(leave).not.toHaveBeenCalled()
    }
  )

  it('keeps a room whose one message comes after many other events of its history', async () => {
    const renames = Array.from({ length: 40 }, (_, i) => ({
      type: 'm.room.member',
      stateKey: BOB,
      content: { membership: 'join', displayname: `Bob ${String(i)}` }
    }))
    const { rooms, leave } = await account(
      [
        {
          ...EMPTY_DM,
          older: [
            ...renames,
            {
              type: 'm.room.message',
              content: { msgtype: 'm.text', body: 'once' }
            }
          ]
        },
        GROUP
      ],
      EMPTY_IN_DIRECT
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  /** Events of its history where only the two show: Bob renamed, again and again. */
  const renames = (count: number): Shape['older'] =>
    Array.from({ length: count }, (_, i) => ({
      type: 'm.room.member',
      stateKey: BOB,
      content: { membership: 'join', displayname: `Bob ${String(i)}` }
    }))

  it('keeps the empty room m.direct lists for them whose history takes several pages to read', async () => {
    const { rooms, leave, forget } = await account(
      [{ ...EMPTY_DM, older: renames(250) }, GROUP],
      EMPTY_IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expectNothingLeft(leave, forget)
  })

  it('keeps an empty room m.direct lists for them where someone else came after many events of its history', async () => {
    const { rooms, leave } = await account(
      [
        {
          ...EMPTY_DM,
          older: [
            ...(renames(250) ?? []),
            {
              type: 'm.room.member',
              stateKey: CAROL,
              content: { membership: 'join' }
            },
            {
              type: 'm.room.member',
              stateKey: CAROL,
              content: { membership: 'leave' }
            }
          ]
        },
        GROUP
      ],
      EMPTY_IN_DIRECT
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  // Never left on a guess: a history the app gives up reading before its
  // start is not proved empty, and the person keeps two rows
  it('keeps an empty room m.direct lists for them whose history is too long to read to its start', async () => {
    const { rooms, leave } = await account(
      [{ ...EMPTY_DM, older: renames(5000) }, GROUP],
      EMPTY_IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expect(leave).not.toHaveBeenCalled()
  })

  it('keeps a room whose history the server does not give', async () => {
    const { rooms, leave } = await account(
      [{ ...EMPTY_DM, historyFails: true }, GROUP],
      EMPTY_IN_DIRECT
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  it('leaves nothing when the room opened is empty too', async () => {
    const second: Shape = { id: '!emptydm2:t', createdAt: NOW - 3 * DAY }
    const { rooms, leave } = await account([EMPTY_DM, second], {
      [BOB]: ['!emptydm:t', '!emptydm2:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!emptydm:t'
    })
    expect(leave).not.toHaveBeenCalled()
  })

  it('never leaves an empty group of two that m.direct does not list', async () => {
    const { rooms, leave } = await account([
      GROUP,
      { id: '!emptygrp:t', createdAt: NOW - 3 * DAY }
    ])

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  it('never leaves an empty room m.direct lists for them that holds a third person, or someone else instead of them', async () => {
    const { rooms, leave } = await account(
      [
        GROUP,
        { id: '!three:t', members: { [BOB]: 'join', [CAROL]: 'join' } },
        { id: '!carolpair:t', members: { [CAROL]: 'join' } }
      ],
      { [BOB]: ['!three:t', '!carolpair:t'] }
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  it('never leaves an empty room m.direct lists for someone else', async () => {
    const { rooms, leave } = await account(
      [GROUP, { id: '!caroldm:t', members: { [CAROL]: 'join' } }],
      { [BOB]: ['!grp:t'], [CAROL]: ['!caroldm:t'] }
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  it('never leaves a room m.direct lists for them that the user is only invited to', async () => {
    const { rooms, leave } = await account(
      [GROUP, { ...EMPTY_DM, creator: BOB, mine: 'invite' }],
      EMPTY_IN_DIRECT
    )

    await rooms.saveDirectRoom(BOB)

    expect(leave).not.toHaveBeenCalled()
  })

  // Case 5 seen from the second side, once the first left the empty DM (an
  // older build of PR #1379): the user stays in it all the same
  it('keeps the empty room m.direct lists for them that they already left, nobody else ever in it', async () => {
    const { rooms, leave, forget } = await account(
      [{ ...EMPTY_DM, creator: BOB, members: { [BOB]: 'leave' } }, GROUP],
      EMPTY_IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expectNothingLeft(leave, forget)
  })
})

describe('the record of what changed, to undo it (rule 3)', () => {
  it('records the room added to m.direct under the person, merged with the record already there, and no room left', async () => {
    const { rooms, stored } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT,
      { migrated: { added: { '!before:t': CAROL } } }
    )

    await rooms.saveDirectRoom(BOB)

    expect(recordOf(stored)).toEqual({
      added: { '!before:t': CAROL, '!grp:t': BOB }
    })
  })

  it('records nothing for a room it makes itself', async () => {
    const { rooms, stored } = await account([])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(recordOf(stored).added?.['!new:t']).toBeUndefined()
  })

  it('records no room m.direct already listed', async () => {
    const { rooms, stored } = await account([GROUP], { [BOB]: ['!grp:t'] })

    await rooms.saveDirectRoom(BOB)

    expect(recordOf(stored).added?.['!grp:t']).toBeUndefined()
  })

  it('records the old group of two it adopts, and nothing else', async () => {
    const { rooms, stored } = await account([GROUP], {
      [CAROL]: ['!carolroom:t']
    })

    await rooms.saveConversationAdoption('!grp:t')

    expect(recordOf(stored)).toEqual({ added: { '!grp:t': BOB } })
  })

  it('writes no record when it adds nothing to m.direct', async () => {
    const { rooms, save } = await account([GROUP], { [BOB]: ['!grp:t'] })

    await rooms.saveConversationAdoption('!grp:t')

    expect(writesOf(save, RECORD)).toEqual([])
  })

  it('never records as added a room it could not list in m.direct, and writes no record then, the empty duplicate kept', async () => {
    const { rooms, save, leave, forget } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT
    )
    const write = save.getMockImplementation() as (
      type: string,
      content: object
    ) => Promise<object>
    save.mockImplementation((type: string, content: object) =>
      type === 'm.direct'
        ? Promise.reject(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))
        : write(type, content)
    )

    await rooms.saveConversationAdoption('!grp:t')

    expect(writesOf(save, RECORD)).toEqual([])
    expectNothingLeft(leave, forget)
  })

  it('still opens the room when the record cannot be written', async () => {
    const { rooms, save, leave, forget } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT
    )
    save.mockImplementation((type: string) =>
      type === RECORD
        ? Promise.reject(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))
        : Promise.resolve({})
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!grp:t'
    })
    expectNothingLeft(leave, forget)
  })
})

describe('a room of two opened from the list becomes the conversation (saveConversationAdoption, rule 4)', () => {
  it('lists the old group of two in m.direct beside the empty duplicate, records it and leaves nothing, making and inviting nothing (case 5, the side that did not click)', async () => {
    const { rooms, stored, leave, forget, create, invite } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT
    )

    await expect(
      rooms.saveConversationAdoption('!grp:t')
    ).resolves.toBeUndefined()

    expect(
      [
        ...((stored(EventType.Direct) as Record<string, string[]>)[BOB] ?? [])
      ].sort()
    ).toEqual(['!emptydm:t', '!grp:t'])
    expect(recordOf(stored)).toEqual({ added: { '!grp:t': BOB } })
    expectNothingLeft(leave, forget)
    expect(create).not.toHaveBeenCalled()
    expect(invite).not.toHaveBeenCalled()
  })

  it('lists an old group of two that is alone with them in m.direct', async () => {
    const { rooms, stored } = await account([GROUP], {
      [CAROL]: ['!carolroom:t']
    })

    await rooms.saveConversationAdoption('!grp:t')

    expect(stored(EventType.Direct)).toEqual({
      [CAROL]: ['!carolroom:t'],
      [BOB]: ['!grp:t']
    })
  })

  it('writes nothing to m.direct for the conversation it already lists, and leaves none of its empty duplicates', async () => {
    const { rooms, save, leave, forget } = await account([EMPTY_DM, GROUP], {
      [BOB]: ['!emptydm:t', '!grp:t']
    })

    await rooms.saveConversationAdoption('!grp:t')

    expect(writesOf(save, EventType.Direct)).toEqual([])
    expectNothingLeft(leave, forget)
  })

  it.each<[string, Shape[], Record<string, string[]> | undefined, string]>([
    [
      'a named group of two',
      [{ id: '!named:t', name: 'Project X', messages: [NOW - DAY] }],
      undefined,
      '!named:t'
    ],
    [
      'a channel a space lists',
      [
        { id: '!childonly:t', messages: [NOW - DAY] },
        spaceListing('!childonly:t', { via: ['t'] })
      ],
      undefined,
      '!childonly:t'
    ],
    [
      'a room of three',
      [
        {
          id: '!three:t',
          members: { [BOB]: 'join', [CAROL]: 'join' },
          messages: [NOW - DAY]
        }
      ],
      undefined,
      '!three:t'
    ],
    [
      'a space of two',
      [{ id: '!space2:t', type: 'm.space', messages: [NOW - DAY] }],
      undefined,
      '!space2:t'
    ],
    [
      'an older group of two beside a newer one',
      [
        { id: '!old:t', messages: [NOW - 10 * DAY] },
        { id: '!new2:t', messages: [NOW - DAY] }
      ],
      undefined,
      '!old:t'
    ],
    [
      'a group of two beside the room of m.direct that holds messages',
      [
        { id: '!dm:t', createdAt: NOW - 120 * DAY, messages: [NOW - 90 * DAY] },
        { id: '!grp:t', messages: [NOW - DAY] }
      ],
      { [BOB]: ['!dm:t'] },
      '!grp:t'
    ],
    [
      'a group of two beside the older room whose history holds their is_direct invitation (case 10p)',
      [
        {
          id: '!dm:t',
          creator: BOB,
          isDirectInHistory: true,
          createdAt: NOW - 120 * DAY,
          messages: [NOW - 90 * DAY]
        },
        { id: '!grp:t', messages: [NOW - DAY] }
      ],
      undefined,
      '!grp:t'
    ],
    ['a room the sync has not loaded', [GROUP], undefined, '!elsewhere:t']
  ])('does nothing for %s', async (_, shapes, direct, opened) => {
    const { rooms, save, leave, create, invite } = await account(
      [...shapes, { id: '!emptydm:t', createdAt: NOW - 3 * DAY }],
      { ...direct, [BOB]: [...(direct?.[BOB] ?? []), '!emptydm:t'] }
    )

    await expect(
      rooms.saveConversationAdoption(opened)
    ).resolves.toBeUndefined()

    expect(save).not.toHaveBeenCalled()
    expect(leave).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(invite).not.toHaveBeenCalled()
  })

  it('never asks back a person who left the group of two opened, and writes nothing', async () => {
    const { rooms, save, invite, create } = await account([
      { ...GROUP, members: { [BOB]: 'leave' } }
    ])

    await expect(
      rooms.saveConversationAdoption('!grp:t')
    ).resolves.toBeUndefined()

    expect(invite).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })

  it('never fails the open when a write fails', async () => {
    const { rooms, save } = await account([EMPTY_DM, GROUP], EMPTY_IN_DIRECT)
    save.mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))

    await expect(
      rooms.saveConversationAdoption('!grp:t')
    ).resolves.toBeUndefined()
  })

  it('never fails the open when the server cannot be read', async () => {
    const { rooms } = await account(
      [
        { ...EMPTY_DM, historyFails: true },
        { ...GROUP, historyFails: true }
      ],
      EMPTY_IN_DIRECT,
      { fails: 'direct' }
    )

    await expect(
      rooms.saveConversationAdoption('!grp:t')
    ).resolves.toBeUndefined()
  })
})

describe('the links between the rooms of a person (fetchConversationOf, rule 5)', () => {
  /** A DM with an older DM and old groups of two beside it, and rooms that are no conversation. */
  const ROOMS: Shape[] = [
    { id: '!dm:t', createdAt: NOW - 60 * DAY, messages: [NOW - DAY] },
    { id: '!dmold:t', createdAt: NOW - 300 * DAY, messages: [NOW - 200 * DAY] },
    {
      id: '!grpold:t',
      createdAt: NOW - 400 * DAY,
      messages: [NOW - 100 * DAY]
    },
    { id: '!grpempty:t', createdAt: NOW - 10 * DAY },
    { id: '!named:t', name: 'Project X', messages: [NOW - 2 * DAY] },
    {
      id: '!three:t',
      members: { [BOB]: 'join', [CAROL]: 'join' },
      messages: [NOW - 2 * DAY]
    },
    { id: '!childonly:t', messages: [NOW - 2 * DAY] },
    spaceListing('!childonly:t', { via: ['t'] })
  ]
  const DIRECT = { [BOB]: ['!dmold:t', '!dm:t'] }

  it('gives, for the direct room, the person, the room itself as the conversation, and their other rooms of two that hold messages', async () => {
    const { rooms } = await account(ROOMS, DIRECT)

    const link = await rooms.fetchConversationOf('!dm:t')

    expect(link).toEqual({
      peerId: BOB,
      conversationRoomId: '!dm:t',
      formerRoomIds: expect.any(Array) as unknown
    })
    expect([...(link?.formerRoomIds ?? [])].sort()).toEqual([
      '!dmold:t',
      '!grpold:t'
    ])
  })

  it('gives, for an old group of two, the conversation with the person, the group among the former rooms', async () => {
    const { rooms } = await account(ROOMS, DIRECT)

    const link = await rooms.fetchConversationOf('!grpold:t')

    expect(link?.peerId).toBe(BOB)
    expect(link?.conversationRoomId).toBe('!dm:t')
    expect([...(link?.formerRoomIds ?? [])].sort()).toEqual([
      '!dmold:t',
      '!grpold:t'
    ])
  })

  it('leads a group of two to the older room whose history holds their is_direct invitation (case 10p)', async () => {
    const { rooms } = await account([
      {
        id: '!dm:t',
        creator: BOB,
        isDirectInHistory: true,
        createdAt: NOW - 120 * DAY,
        messages: [NOW - 90 * DAY]
      },
      { id: '!grp:t', messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchConversationOf('!grp:t')).resolves.toEqual({
      peerId: BOB,
      conversationRoomId: '!dm:t',
      formerRoomIds: ['!grp:t']
    })
  })

  it.each([
    ['a named group of two', '!named:t'],
    ['a room of three', '!three:t'],
    ['a channel a space lists', '!childonly:t'],
    ['a space', '!space:t'],
    ['a room the sync has not loaded', '!elsewhere:t']
  ])('answers null for %s', async (_, roomId) => {
    const { rooms } = await account(ROOMS, DIRECT)

    await expect(rooms.fetchConversationOf(roomId)).resolves.toBeNull()
  })

  it('answers null for the direct room of a person who left it', async () => {
    const { rooms } = await account(
      [{ id: '!dm:t', members: { [BOB]: 'leave' }, messages: [NOW - DAY] }],
      { [BOB]: ['!dm:t'] }
    )

    await expect(rooms.fetchConversationOf('!dm:t')).resolves.toBeNull()
  })

  it('answers null for a room of two the user is only invited to', async () => {
    const { rooms } = await account([
      { id: '!pending:t', creator: BOB, mine: 'invite', messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchConversationOf('!pending:t')).resolves.toBeNull()
  })

  it('only reads: writes, leaves and makes nothing', async () => {
    const { rooms, save, leave, forget, create, invite } = await account(
      [EMPTY_DM, GROUP],
      EMPTY_IN_DIRECT
    )

    await rooms.fetchConversationOf('!grp:t')
    await rooms.fetchConversationOf('!emptydm:t')

    expect(save).not.toHaveBeenCalled()
    expect(leave).not.toHaveBeenCalled()
    expect(forget).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(invite).not.toHaveBeenCalled()
  })
})

// Review of PR #1379 (2026-11-20): a bot or the listener of the suggestions
// is no person to write to (AGENTS.md « Bots »: an account whose id starts
// with @bot_ / @hermes_, the listener of `suggestions_user_id`, invited by
// Synapse to every room made in the clear); the first events of a room are
// read once; two writes of m.direct or of the record at once lose nothing

const LISTENER = '@twake-assistant:t'

/** An unnamed room of the user and this account alone, with messages. */
function pairWith(peer: string, membership: Membership = 'join'): Shape {
  return {
    id: '!botpair:t',
    members: { [peer]: membership },
    createdAt: NOW - 60 * DAY,
    messages: [NOW - 2 * DAY, NOW - DAY]
  }
}

/** The empty direct room m.direct lists for this account. */
function emptyDirectWith(peer: string): Shape {
  return {
    id: '!botdm:t',
    members: { [peer]: 'join' },
    isDirectInHistory: true,
    createdAt: NOW - 7 * DAY
  }
}

const NOT_PEOPLE: [string, string, Membership][] = [
  ['the listener of the suggestions', LISTENER, 'join'],
  ['the listener of the suggestions, only invited', LISTENER, 'invite'],
  ['a bot whose id starts with @bot_', '@bot_x:t', 'join'],
  ['a bot whose id starts with @hermes_', '@hermes_y:t', 'join']
]

describe('a bot or the listener is never the person of a room of two (review of PR #1379)', () => {
  it.each(NOT_PEOPLE)(
    'opening an unnamed room of the user and %s adopts nothing: nothing written to m.direct, no record, nothing left',
    async (_, peer, membership) => {
      const { rooms, save, leave, forget } = await account(
        [pairWith(peer, membership), emptyDirectWith(peer)],
        { [peer]: ['!botdm:t'] },
        { listener: LISTENER }
      )

      await expect(
        rooms.saveConversationAdoption('!botpair:t')
      ).resolves.toBeUndefined()

      expect(save).not.toHaveBeenCalled()
      expect(leave).not.toHaveBeenCalled()
      expect(forget).not.toHaveBeenCalled()
    }
  )

  it.each(NOT_PEOPLE)(
    'leads an unnamed room of the user and %s to no conversation (fetchConversationOf)',
    async (_, peer, membership) => {
      const { rooms } = await account([pairWith(peer, membership)], undefined, {
        listener: LISTENER
      })

      await expect(rooms.fetchConversationOf('!botpair:t')).resolves.toBeNull()
    }
  )

  it.each(NOT_PEOPLE)(
    'never takes an unnamed room of the user and %s for the conversation with it (fetchDirectRoomId)',
    async (_, peer, membership) => {
      const { rooms } = await account(
        [pairWith(peer, membership)],
        { [CAROL]: ['!carolroom:t'] },
        { listener: LISTENER }
      )

      await expect(rooms.fetchDirectRoomId(peer)).resolves.toBeNull()
    }
  )

  it.each(NOT_PEOPLE)(
    'never opens an unnamed room of the user and %s to write to it, nor lists it in m.direct (saveDirectRoom)',
    async (_, peer, membership) => {
      const { rooms, create, save } = await account(
        [pairWith(peer, membership)],
        { [CAROL]: ['!carolroom:t'] },
        { listener: LISTENER }
      )

      await expect(rooms.saveDirectRoom(peer)).resolves.toEqual({
        ok: true,
        roomId: '!new:t'
      })
      expect(create).toHaveBeenCalledTimes(1)
      expect(listedInDirect(save)).not.toContain('!botpair:t')
    }
  )

  it.each(NOT_PEOPLE.filter(([, peer]) => peer !== LISTENER))(
    'opens the direct room m.direct lists for %s, even empty, over an unnamed room of two with it that holds messages, and leaves nothing',
    async (_, peer) => {
      const { rooms, save, leave, create } = await account(
        [pairWith(peer), emptyDirectWith(peer)],
        { [peer]: ['!botdm:t'] },
        { listener: LISTENER }
      )

      await expect(rooms.saveDirectRoom(peer)).resolves.toEqual({
        ok: true,
        roomId: '!botdm:t'
      })
      expect(listedInDirect(save)).not.toContain('!botpair:t')
      expect(leave).not.toHaveBeenCalled()
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('still opens the direct room of a bot that m.direct lists, as the room of the assistant (D98)', async () => {
    const { rooms, create } = await account(
      [{ ...pairWith('@bot_x:t'), id: '!botdm:t' }],
      { '@bot_x:t': ['!botdm:t'] },
      { listener: LISTENER }
    )

    await expect(rooms.saveDirectRoom('@bot_x:t')).resolves.toEqual({
      ok: true,
      roomId: '!botdm:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('still opens the direct room of a bot that its is_direct invitation names', async () => {
    const { rooms, create } = await account(
      [
        {
          ...pairWith('@bot_x:t'),
          id: '!botdm:t',
          creator: '@bot_x:t',
          invitedBy: '@bot_x:t'
        }
      ],
      undefined,
      { listener: LISTENER }
    )

    await expect(rooms.saveDirectRoom('@bot_x:t')).resolves.toEqual({
      ok: true,
      roomId: '!botdm:t'
    })
    expect(create).not.toHaveBeenCalled()
  })
})

// The account of the side service is invited to the room of a call that
// starts, direct rooms included: it must never turn a room of two into a room
// of three that is not the conversation, nor be the person of one (2026-12-10)
const SIDE_SERVICE = '@twake-chat-side:t'

describe('the account of the side service is no person of a room of two', () => {
  it.each([['join'], ['invite']] as [Membership][])(
    'leads an unnamed room of the user and it (%s) to no conversation',
    async membership => {
      const { rooms } = await account(
        [pairWith(SIDE_SERVICE, membership)],
        undefined,
        { sideService: SIDE_SERVICE }
      )

      await expect(rooms.fetchConversationOf('!botpair:t')).resolves.toBeNull()
    }
  )

  it('never takes an unnamed room of the user and it for the conversation with it', async () => {
    const { rooms } = await account(
      [pairWith(SIDE_SERVICE)],
      { [CAROL]: ['!carolroom:t'] },
      { sideService: SIDE_SERVICE }
    )

    await expect(rooms.fetchDirectRoomId(SIDE_SERVICE)).resolves.toBeNull()
  })
})

/** How many `/messages` were asked for each room. */
function readsByRoom(history: jest.SpyInstance): Record<string, number> {
  const reads: Record<string, number> = {}
  for (const [roomId] of history.mock.calls as [string][]) {
    reads[roomId] = (reads[roomId] ?? 0) + 1
  }
  return reads
}

/** Case 10p: no room of m.direct has a message, so both rooms of two are read. */
const NEVER_LISTED: Shape[] = [
  {
    id: '!dm:t',
    creator: BOB,
    isDirectInHistory: true,
    createdAt: NOW - 120 * DAY,
    messages: [NOW - 90 * DAY]
  },
  { id: '!grp:t', messages: [NOW - DAY] }
]

describe('the original invitation is read once per room (review of PR #1379)', () => {
  it.each<[string, (rooms: MatrixRoomManagement) => Promise<unknown>]>([
    [
      'asked twice which room is the conversation (the assistant questions ask at each change)',
      async rooms => {
        await rooms.fetchDirectRoomId(BOB)
        await rooms.fetchDirectRoomId(BOB)
      }
    ],
    [
      'asked which room is the conversation, then for the links of a room',
      async rooms => {
        await rooms.fetchDirectRoomId(BOB)
        await rooms.fetchConversationOf('!grp:t')
      }
    ],
    [
      'asked twice for the links of a room',
      async rooms => {
        await rooms.fetchConversationOf('!grp:t')
        await rooms.fetchConversationOf('!dm:t')
      }
    ],
    [
      'asked twice at the same time',
      rooms =>
        Promise.all([
          rooms.fetchDirectRoomId(BOB),
          rooms.fetchDirectRoomId(BOB)
        ])
    ]
  ])(
    'asks the server once for each room when %s, and still answers the room of the invitation',
    async (_, ask) => {
      const { rooms, history } = await account(NEVER_LISTED, {
        [CAROL]: ['!carolroom:t']
      })

      await ask(rooms)

      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!dm:t')
      expect(readsByRoom(history)).toEqual({ '!dm:t': 1, '!grp:t': 1 })
    }
  )

  it('lets another account read the same rooms for itself (one client each, D373)', async () => {
    const first = await account(NEVER_LISTED)
    await first.rooms.fetchDirectRoomId(BOB)
    const second = await account(NEVER_LISTED)

    await expect(second.rooms.fetchDirectRoomId(BOB)).resolves.toBe('!dm:t')
    expect(readsByRoom(second.history)).toEqual({ '!dm:t': 1, '!grp:t': 1 })
  })
})

describe('m.direct and the record written by two at once lose nothing (review of PR #1379)', () => {
  const BOB_GROUP: Shape = {
    id: '!grpbob:t',
    createdAt: NOW - 200 * DAY,
    messages: [NOW - DAY]
  }
  const CAROL_GROUP: Shape = {
    id: '!grpcarol:t',
    members: { [CAROL]: 'join' },
    createdAt: NOW - 200 * DAY,
    messages: [NOW - DAY]
  }

  it.each<[string, (rooms: MatrixRoomManagement) => Promise<unknown>]>([
    [
      'two old groups of two opened at the same time, for two people',
      rooms =>
        Promise.all([
          rooms.saveConversationAdoption('!grpbob:t'),
          rooms.saveConversationAdoption('!grpcarol:t')
        ])
    ],
    [
      'an old group opened while Message adopts another, for two people',
      rooms =>
        Promise.all([
          rooms.saveConversationAdoption('!grpbob:t'),
          rooms.saveDirectRoom(CAROL)
        ])
    ]
  ])(
    'lists both rooms in m.direct and records both when %s',
    async (_, adopt) => {
      const { rooms, stored } = await account([BOB_GROUP, CAROL_GROUP])

      await adopt(rooms)

      expect(stored(EventType.Direct)).toEqual({
        [BOB]: ['!grpbob:t'],
        [CAROL]: ['!grpcarol:t']
      })
      expect(recordOf(stored).added).toEqual({
        '!grpbob:t': BOB,
        '!grpcarol:t': CAROL
      })
    }
  )

  it('records both rooms added, and no room left, when two people are adopted at the same time, each with an empty duplicate in m.direct', async () => {
    const { rooms, stored, leave, forget } = await account(
      [
        BOB_GROUP,
        CAROL_GROUP,
        { ...EMPTY_DM, id: '!emptybob:t' },
        { ...EMPTY_DM, id: '!emptycarol:t', members: { [CAROL]: 'join' } }
      ],
      { [BOB]: ['!emptybob:t'], [CAROL]: ['!emptycarol:t'] }
    )

    await Promise.all([
      rooms.saveConversationAdoption('!grpbob:t'),
      rooms.saveConversationAdoption('!grpcarol:t')
    ])

    expect(recordOf(stored)).toEqual({
      added: { '!grpbob:t': BOB, '!grpcarol:t': CAROL }
    })
    expect(stored(EventType.Direct)).toEqual({
      [BOB]: ['!emptybob:t', '!grpbob:t'],
      [CAROL]: ['!emptycarol:t', '!grpcarol:t']
    })
    expectNothingLeft(leave, forget)
  })
})

// Issue #1445: someone of the same server makes a room of two the user did
// not ask for, readable by anyone, and leaves; the user joins it at once
// (D248). Only one of the two may have made it, and its history must stay
// among its members: shared, invited or joined (absent reads shared, spec).
const MALLORY = '@mallory:t'

/** The room Mallory made for Alice and Bob, then left. */
const TRAP: Shape = {
  id: '!trap:t',
  creator: MALLORY,
  members: { [BOB]: 'join', [MALLORY]: 'leave' },
  historyVisibility: 'world_readable',
  createdAt: NOW - DAY,
  messages: [NOW - DAY + 60_000]
}

describe('a room of two someone else made is never the conversation (#1445)', () => {
  it.each<[string, Partial<Shape>]>([
    ['readable by anyone', {}],
    ['with a shared history', { historyVisibility: 'shared' }],
    ['with no history visibility event', { historyVisibility: null }],
    ['of room version 11 (no creator in its content)', { roomVersion: '11' }]
  ])(
    '« Message » makes a new room rather than open the room of two a third person made, %s, and writes it nowhere',
    async (_, change) => {
      const { rooms, create, save } = await account([{ ...TRAP, ...change }])

      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!new:t'
      })
      expect(create).toHaveBeenCalledTimes(1)
      expect(listedInDirect(save)).not.toContain('!trap:t')
    }
  )

  it('opens the room of m.direct, though empty, rather than the room of two a third person made', async () => {
    const dm: Shape = { id: '!dm:t', createdAt: NOW - 3 * DAY }

    const { rooms, create, save } = await account([TRAP, dm], {
      [BOB]: ['!dm:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    expect(create).not.toHaveBeenCalled()
    expect(listedInDirect(save)).not.toContain('!trap:t')
  })

  it('never takes by rule 1 the room of two whose first events hold is_direct invitations its third creator sent', async () => {
    const dm: Shape = { id: '!dm:t', createdAt: NOW - 3 * DAY }

    const { rooms, save } = await account(
      [{ ...TRAP, isDirectInHistory: true }, dm],
      { [BOB]: ['!dm:t'] }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!dm:t'
    })
    expect(listedInDirect(save)).not.toContain('!trap:t')
  })

  it('adopts nothing when the user opens from the list the room of two a third person made', async () => {
    const { rooms, save, stored } = await account([TRAP], {
      [CAROL]: ['!carolroom:t']
    })

    await rooms.saveConversationAdoption('!trap:t')

    expect(writesOf(save, EventType.Direct)).toEqual([])
    expect(stored(EventType.Direct)).toEqual({ [CAROL]: ['!carolroom:t'] })
  })

  it('shows no link to Bob from the room of two a third person made', async () => {
    const { rooms } = await account([TRAP])

    await expect(rooms.fetchConversationOf('!trap:t')).resolves.toBeNull()
  })

  it.each<[string, string]>([
    ['the user', ME],
    ['Bob', BOB]
  ])(
    '« Message » makes a new room rather than open the room of two %s made readable by anyone',
    async (_, creator) => {
      const open: Shape = {
        id: '!open:t',
        creator,
        historyVisibility: 'world_readable',
        messages: [NOW - DAY]
      }

      const { rooms, create, save } = await account([open])

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!new:t'
      })
      expect(create).toHaveBeenCalledTimes(1)
      expect(listedInDirect(save)).not.toContain('!open:t')
    }
  )

  it.each<[string, string, string | null, string]>([
    ['the user', ME, 'shared', '10'],
    ['the user', ME, 'invited', '10'],
    ['the user', ME, 'joined', '10'],
    ['the user', ME, null, '10'],
    ['Bob', BOB, 'shared', '10'],
    ['Bob', BOB, 'invited', '10'],
    ['Bob', BOB, 'joined', '10'],
    ['Bob', BOB, null, '10'],
    ['the user', ME, 'shared', '11'],
    ['Bob', BOB, 'joined', '11']
  ])(
    'opens the room of two %s made with the history %s (room version %s), lists it in m.direct and makes none',
    async (_, creator, historyVisibility, roomVersion) => {
      const pair: Shape = {
        id: '!pair:t',
        creator,
        historyVisibility,
        roomVersion,
        messages: [NOW - DAY]
      }

      const { rooms, create, save } = await account([pair])

      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!pair:t')
      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!pair:t'
      })
      expect(listedInDirect(save)).toContain('!pair:t')
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('still opens the room m.direct lists with Bob, whoever made it and whoever reads its history (flagged rooms keep their rule)', async () => {
    const { rooms, create } = await account([TRAP], { [BOB]: ['!trap:t'] })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!trap:t'
    })
    expect(create).not.toHaveBeenCalled()
  })
})
