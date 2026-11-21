// PR #1379, measured on 2026-11-21: « Message » clicked as the page loads
// waited for the whole room list, 10 s at most; on an account of 486 rooms the
// timer decided (10.9 s), and a first run saw no room and no m.direct at the
// click. The window of the sliding sync is filled by the last event of any
// type: a room the list has not loaded is not an older one.
//
// The need: the conversation with a person is chosen on complete candidates.
// The room index (every joined room with its counts, its people and whether
// it is named, asked for every account once the room list stopped widening,
// at once by a click on « Message » made before that) and the server copy
// of m.direct find them, whatever the list loaded; a room a space lists by
// `m.space.child` is never one, even when the client does not hold the space.
// The candidates the client does not hold are subscribed beside the other
// subscriptions, and the rule of D772/D773 runs once a sync response that
// brings them has completed (D518). No timer decides: a failure is an error,
// nothing made nor written.
//
// The seam assumed: MatrixRoomManagement is given the repository of the same
// client (`{ repository }`). Here it is the real MatrixChatRepository on a
// real SlidingSync; only the network is faked: the room index
// (`client.slidingSync`) answers as Synapse does (MSC4186: lists with their
// ranges, filters and required_state, room subscriptions), each new set of
// room subscriptions gets a sync response that brings its rooms, and each
// widening of the list gets a response that counts the rooms of the account.
import {
  ClientEvent,
  createClient,
  EventType,
  type MatrixClient,
  MatrixError,
  MatrixEvent,
  Room,
  RoomMemberEvent,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  type Extension,
  type MSC3575List,
  type MSC3575RoomData,
  type MSC3575RoomSubscription,
  type MSC3575SlidingSyncRequest,
  type MSC3575SlidingSyncResponse,
  SlidingSync,
  SlidingSyncState
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { ROOM_LIST, ROOM_LIST_AUTO_MAX } from './MatrixRoomListReader'
import { MatrixRoomManagement } from './MatrixRoomManagement'

const HOMESERVER = 'https://matrix.twake.app'
const ME = '@alice:t'
const BOB = '@bob:t'
const CAROL = '@carol:t'
const DAVE = '@dave:t'
const DAY = 86_400_000
const NOW = Date.UTC(2026, 10, 21, 12)
const RECORD = 'app.twake.chat.direct_migrated'

type Membership = 'join' | 'invite' | 'leave'

/** A room as the server holds it. */
interface Shape {
  id: string
  /** Besides the user. Default: Bob joined. */
  members?: Record<string, Membership>
  name?: string
  /** The `type` of `m.room.create`: `m.space` for a space. */
  type?: string
  /** A space: the rooms its `m.space.child` links list. */
  children?: string[]
  /** A space: the rooms whose link it removed (an empty content). */
  removedChildren?: string[]
  /** The membership of the user. Default: joined. */
  me?: Membership
  createdAt?: number
  /** Times of its messages, sent by Bob. */
  messages?: number[]
}

const membersOf = (shape: Shape): Record<string, Membership> =>
  shape.members ?? { [BOB]: 'join' }

/** The state the server keeps for the room, as `required_state` gives it. */
function stateOf(shape: Shape): MSC3575RoomData['required_state'] {
  const at = shape.createdAt ?? NOW - 100 * DAY
  let n = 0
  const state = (
    type: string,
    stateKey: string,
    content: Record<string, unknown>,
    sender = ME
  ): MSC3575RoomData['required_state'][number] => ({
    type,
    state_key: stateKey,
    content,
    sender,
    event_id: `$s${shape.id.slice(1, -2)}${String((n += 1))}`,
    origin_server_ts: at
  })
  return [
    state(EventType.RoomCreate, '', {
      creator: ME,
      room_version: '10',
      ...(shape.type && { type: shape.type })
    }),
    state(EventType.RoomMember, ME, { membership: shape.me ?? 'join' }),
    ...Object.entries(membersOf(shape)).map(([userId, membership]) =>
      state(EventType.RoomMember, userId, { membership }, userId)
    ),
    state(EventType.RoomJoinRules, '', { join_rule: 'invite' }),
    ...(shape.name === undefined
      ? []
      : [state(EventType.RoomName, '', { name: shape.name })]),
    ...(shape.children ?? []).map(child =>
      state(EventType.SpaceChild, child, { via: ['t'] })
    ),
    ...(shape.removedChildren ?? []).map(child =>
      state(EventType.SpaceChild, child, {})
    )
  ]
}

/** The room as the SDK builds it from a sync that brought it whole. */
async function makeRoom(client: MatrixClient, shape: Shape): Promise<Room> {
  const room = new Room(shape.id, client, ME)
  await room.addLiveEvents(
    stateOf(shape).map(
      event => new MatrixEvent({ ...event, room_id: shape.id })
    ),
    { addToState: true }
  )
  await room.addLiveEvents(
    (shape.messages ?? []).map(
      (ts, index) =>
        new MatrixEvent({
          type: EventType.RoomMessage,
          sender: BOB,
          event_id: `$m${shape.id.slice(1, -2)}${String(index)}`,
          room_id: shape.id,
          origin_server_ts: ts,
          content: { msgtype: 'm.text', body: 'hi' }
        })
    ),
    { addToState: false }
  )
  room.updateMyMembership('join')
  room.recalculate()
  return room
}

/** `required_state` of MSC4186: `*` for any type or key, `$ME` the user. */
function requiredState(
  shape: Shape,
  wanted: string[][] = []
): MSC3575RoomData['required_state'] {
  return stateOf(shape).filter(event =>
    wanted.some(
      ([type, key]) =>
        (type === '*' || type === event.type) &&
        (key === '*' ||
          key === event.state_key ||
          (key === '$ME' && event.state_key === ME))
    )
  )
}

const lastActivity = (shape: Shape): number =>
  Math.max(shape.createdAt ?? NOW - 100 * DAY, ...(shape.messages ?? []))

/** A list filter of MSC4186: `null` among `room_types` is a room with no type. */
function passes(
  shape: Shape,
  filters: MSC3575List['filters'],
  isDm: boolean
): boolean {
  const type = shape.type ?? null
  return (
    (!filters?.room_types ||
      (filters.room_types as (string | null)[]).includes(type)) &&
    !(filters?.not_room_types as (string | null)[] | undefined)?.includes(
      type
    ) &&
    (filters?.is_dm === undefined || filters.is_dm === isDm)
  )
}

/** What Synapse answers for a room: counts, heroes for an unnamed room, is_dm. */
function roomData(
  shape: Shape,
  isDm: boolean,
  wanted: MSC3575RoomSubscription
): MSC3575RoomData {
  const members = Object.entries(membersOf(shape))
  const count = (membership: Membership): number =>
    members.filter(([, value]) => value === membership).length
  const present = members.filter(([, value]) => value !== 'leave')
  const heroes = (present.length > 0 ? present : members).map(([userId]) => ({
    user_id: userId,
    displayname: userId.slice(1, -2)
  }))
  const mine = (membership: Membership): number =>
    (shape.me ?? 'join') === membership ? 1 : 0
  const isInvite = shape.me === 'invite'
  return {
    ...(shape.name === undefined ? { heroes } : { name: shape.name }),
    joined_count: mine('join') + count('join'),
    invited_count: mine('invite') + count('invite'),
    ...(isDm && { is_dm: true }),
    bump_stamp: lastActivity(shape),
    initial: true,
    // An invitation comes with its stripped state alone
    required_state: isInvite ? [] : requiredState(shape, wanted.required_state),
    ...(isInvite && { invite_state: requiredState(shape, [['*', '*']]) }),
    timeline: []
  } as MSC3575RoomData
}

interface Server {
  /** Every room of the user on the server, loaded by the sync or not. */
  rooms: Shape[]
  /** m.direct as the server holds it now. */
  direct: () => Record<string, string[]>
}

/** The room index: one sliding sync request, answered as Synapse does. */
function answerIndex(
  server: Server,
  request: MSC3575SlidingSyncRequest
): MSC3575SlidingSyncResponse {
  const dms = new Set(Object.values(server.direct()).flat())
  const response: MSC3575SlidingSyncResponse = {
    pos: 'index',
    lists: {},
    rooms: {},
    extensions: {}
  }
  const give = (shape: Shape, wanted: MSC3575RoomSubscription): void => {
    const data = roomData(shape, dms.has(shape.id), wanted)
    const before = response.rooms[shape.id]
    // A room of two lists comes once, with the state both asked for
    const seen = new Set(before?.required_state.map(event => event.event_id))
    response.rooms[shape.id] = before
      ? {
          ...before,
          required_state: [
            ...before.required_state,
            ...data.required_state.filter(event => !seen.has(event.event_id))
          ]
        }
      : data
  }
  for (const [name, list] of Object.entries(request.lists ?? {})) {
    const pool = server.rooms
      .filter(shape => passes(shape, list.filters, dms.has(shape.id)))
      .sort((a, b) => lastActivity(b) - lastActivity(a))
    response.lists[name] = { count: pool.length }
    for (const [start = 0, end = 0] of list.ranges) {
      for (const shape of pool.slice(start, end + 1)) give(shape, list)
    }
  }
  for (const [roomId, wanted] of Object.entries(
    request.room_subscriptions ?? {}
  )) {
    const shape = server.rooms.find(entry => entry.id === roomId)
    if (shape) give(shape, wanted)
  }
  return response
}

const flush = async (times = 20): Promise<void> => {
  for (let i = 0; i < times; i++) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

/** The adapter as the session wires it: the repository of the same client. */
const RoomManagement = MatrixRoomManagement as new (
  client: MatrixClient,
  options: {
    suggestionsUserId?: string | null
    repository: MatrixChatRepository
  }
) => MatrixRoomManagement

interface Account {
  rooms: MatrixRoomManagement
  repository: MatrixChatRepository
  /** Every set of room subscriptions given to the sliding sync, in order. */
  subscriptions: Set<string>[]
  /** Every room id ever subscribed to. */
  subscribed: () => Set<string>
  /** Brings these rooms in a response: in the client, its RoomData told. */
  deliver: (roomIds: readonly string[]) => Promise<void>
  /** Ends the response being read: its last extension is done (D518). */
  complete: () => Promise<void>
  /** The sync fails before its response is read. */
  fail: () => void
  /**
   * The room index request fails while `isDown`; else it answers after
   * `delayMs` (Infinity: never, the request hangs). `when`: for each request,
   * whether a widening of the list was in flight and the last room of its
   * window then.
   */
  index: {
    isDown: boolean
    asked: number
    delayMs: number
    when: { isStepInFlight: boolean; windowEnd: number }[]
  }
  /** A widening of the list was sent and no response has come since. */
  isStepInFlight: () => boolean
  /** The user leaves the room on the server: no response brings it again. */
  leave: (roomId: string) => void
  /**
   * The user joins the room on the server (another device, an invitation
   * answered elsewhere): the next responses count it; none brings it until
   * the spec delivers it or it is subscribed to.
   */
  join: (shape: Shape) => void
  /**
   * The user leaves the room and a response tells it, as the sliding sync of
   * the SDK does: the room held, its state saying the user left.
   */
  seeLeave: (roomId: string) => Promise<void>
  /** The user forgets a room: the client no longer holds it (SDK forget). */
  forget: (roomId: string) => void
  create: jest.SpyInstance
  save: jest.SpyInstance
  stored: (type: string) => unknown
}

/**
 * The account of Alice: `loaded` the rooms the list brought, `unloaded`
 * those it has not; `direct` her m.direct as the sync gave it (undefined:
 * not arrived yet), `serverDirect` the copy of the server. With `auto`, every
 * new subscription gets a response that brings its rooms at once. With
 * `isIndexDown`, the room index fails whenever it is asked; with
 * `indexDelayMs`, it answers that late (Infinity: never). With `isStalled`,
 * the server sends no first response. `windowEnd`: the last room of the
 * window of the list. Each widening of the list is answered `stepDelayMs`
 * later (Infinity: only by the next response the spec sends); its response
 * counts the rooms and brings none, the spec says which rooms are held.
 */
async function account({
  loaded,
  unloaded = [],
  direct,
  serverDirect = direct,
  auto = true,
  isIndexDown = false,
  indexDelayMs = 0,
  isStalled = false,
  windowEnd = 29,
  stepDelayMs = 0
}: {
  loaded: Shape[]
  unloaded?: Shape[]
  direct?: Record<string, string[]>
  serverDirect?: Record<string, string[]>
  auto?: boolean
  isIndexDown?: boolean
  indexDelayMs?: number
  isStalled?: boolean
  windowEnd?: number
  stepDelayMs?: number
}): Promise<Account> {
  const client = createClient({
    baseUrl: HOMESERVER,
    userId: ME,
    // Any request the spec does not fake fails at once
    fetchFn: () => Promise.reject(new Error('not faked'))
  })
  const held = await Promise.all(loaded.map(shape => makeRoom(client, shape)))
  const byId = new Map(held.map(room => [room.roomId, room]))
  jest.spyOn(client, 'getRooms').mockImplementation(() => [...byId.values()])
  jest
    .spyOn(client, 'getRoom')
    .mockImplementation(roomId => byId.get(roomId ?? '') ?? null)
  const onServer = new Map<string, unknown>([
    [EventType.Direct, serverDirect ?? null],
    [RECORD, null]
  ])
  jest.spyOn(client, 'getAccountData').mockImplementation(type => {
    const content = type === EventType.Direct ? direct : undefined
    return content ? new MatrixEvent({ type, content }) : undefined
  })
  jest
    .spyOn(client, 'getAccountDataFromServer')
    .mockImplementation(type =>
      new Promise(resolve => setTimeout(resolve, 0)).then(
        () => (onServer.get(type) ?? null) as never
      )
    )
  const save = jest
    .spyOn(client, 'setAccountData')
    .mockImplementation((type, content) => {
      onServer.set(type, content)
      return Promise.resolve({})
    })
  const server: Server = {
    rooms: [...loaded, ...unloaded],
    direct: () =>
      (onServer.get(EventType.Direct) ?? {}) as Record<string, string[]>
  }
  jest
    .spyOn(client, 'getJoinedRooms')
    .mockImplementation(() =>
      Promise.resolve({ joined_rooms: server.rooms.map(shape => shape.id) })
    )
  const index: Account['index'] = {
    isDown: isIndexDown,
    asked: 0,
    delayMs: indexDelayMs,
    when: []
  }
  let isStepInFlight = false
  const windowOf = (): number =>
    slidingSync.getListParams(ROOM_LIST)?.ranges[0]?.[1] ?? 0
  jest.spyOn(client, 'slidingSync').mockImplementation(request => {
    index.asked += 1
    index.when.push({ isStepInFlight, windowEnd: windowOf() })
    if (index.isDown) {
      return Promise.reject(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))
    }
    const answer = answerIndex(server, request)
    if (index.delayMs === 0) return Promise.resolve(answer)
    // Offline, or a server that never answers: the request hangs
    if (index.delayMs === Infinity) return new Promise(() => undefined)
    return new Promise(resolve =>
      setTimeout(() => {
        resolve(answer)
      }, index.delayMs)
    )
  })
  // The original invitation is not readable: rule 1 finds nothing there
  jest
    .spyOn(client, 'createMessagesRequest')
    .mockRejectedValue(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))
  const create = jest
    .spyOn(client, 'createRoom')
    .mockResolvedValue({ room_id: '!new:t' })
  jest.spyOn(client, 'invite').mockResolvedValue({})
  jest.spyOn(client, 'getProfileInfo').mockResolvedValue({})

  const slidingSync = new SlidingSync(
    HOMESERVER,
    new Map([[ROOM_LIST, { ranges: [[0, windowEnd]] }]]),
    {},
    client,
    30_000
  )
  // The SDK counts the rooms of the list from its responses
  let isSynced = false
  jest
    .spyOn(slidingSync, 'getListData')
    .mockImplementation(() =>
      isSynced
        ? { joinedCount: server.rooms.length, roomIndexToRoomId: {} }
        : null
    )
  const extensions: Extension<object, object>[] = []
  jest.spyOn(slidingSync, 'registerExtension').mockImplementation(extension => {
    extensions.push(extension as Extension<object, object>)
  })
  const subscriptions: Set<string>[] = []
  let pos = 0
  let response: MSC3575SlidingSyncResponse | null = null
  const open = (): MSC3575SlidingSyncResponse => {
    if (response) return response
    response = {
      pos: String((pos += 1)),
      lists: { [ROOM_LIST]: { count: server.rooms.length } },
      rooms: {},
      extensions: {}
    }
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.RequestFinished,
      response
    )
    return response
  }
  const deliver = async (roomIds: readonly string[]): Promise<void> => {
    open()
    for (const roomId of roomIds) {
      const shape = server.rooms.find(entry => entry.id === roomId)
      if (!shape) continue
      if (!byId.has(roomId)) byId.set(roomId, await makeRoom(client, shape))
      slidingSync.emit(
        SlidingSyncEvent.RoomData,
        roomId,
        roomData(shape, false, {})
      )
    }
  }
  const complete = async (): Promise<void> => {
    const read = open()
    response = null
    // Any response answers the widening: the request held the new range
    isSynced = true
    isStepInFlight = false
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.Complete,
      read
    )
    for (const extension of extensions) await extension.onResponseComplete?.()
  }
  jest
    .spyOn(slidingSync, 'modifyRoomSubscriptions')
    .mockImplementation(roomIds => {
      const before = subscriptions.at(-1) ?? new Set<string>()
      subscriptions.push(new Set(roomIds))
      const added = [...roomIds].filter(roomId => !before.has(roomId))
      if (auto && added.length > 0) {
        setTimeout(() => {
          void deliver(added).then(complete)
        }, 0)
      }
    })
  const setRanges = slidingSync.setListRanges.bind(slidingSync)
  jest.spyOn(slidingSync, 'setListRanges').mockImplementation((key, ranges) => {
    isStepInFlight = true
    setRanges(key, ranges)
    if (stepDelayMs !== Infinity) {
      setTimeout(() => {
        void deliver([]).then(complete)
      }, stepDelayMs)
    }
  })
  const repository = new MatrixChatRepository(client, slidingSync)
  repository.watchResponses()
  // The first response of the sync: the rooms the list loaded
  if (!isStalled) {
    await deliver(loaded.map(shape => shape.id))
    await complete()
  }
  await flush()
  return {
    rooms: new RoomManagement(client, { suggestionsUserId: null, repository }),
    repository,
    subscriptions,
    subscribed: () => new Set(subscriptions.flatMap(set => [...set])),
    deliver,
    complete,
    fail: () => {
      response = null
      slidingSync.emit(
        SlidingSyncEvent.Lifecycle,
        SlidingSyncState.RequestFinished,
        null,
        new MatrixError({ errcode: 'M_UNKNOWN' }, 502)
      )
    },
    index,
    isStepInFlight: () => isStepInFlight,
    leave: roomId => {
      server.rooms = server.rooms.filter(shape => shape.id !== roomId)
    },
    join: shape => {
      server.rooms = [...server.rooms, shape]
    },
    seeLeave: async roomId => {
      const shape = server.rooms.find(entry => entry.id === roomId)
      if (!shape) throw new Error(`No room ${roomId} on the server`)
      server.rooms = server.rooms.filter(entry => entry !== shape)
      const left: Shape = { ...shape, me: 'leave' }
      open()
      // sliding-sync-sdk keeps the membership `join` of any room it is sent:
      // the state of the room says the user left
      const room = await makeRoom(client, left)
      byId.set(roomId, room)
      const data = roomData(left, false, {
        required_state: [[EventType.RoomMember, '$ME']]
      })
      slidingSync.emit(SlidingSyncEvent.RoomData, roomId, {
        ...data,
        timeline: data.required_state
      })
      const member = room.getMember(ME)
      const event = member?.events.member
      if (member && event) {
        client.emit(ClientEvent.Event, event)
        client.emit(RoomMemberEvent.Membership, event, member, 'join')
      }
      await complete()
    },
    forget: roomId => {
      byId.delete(roomId)
      client.emit(ClientEvent.DeleteRoom, roomId)
    },
    create,
    save,
    stored: type => onServer.get(type)
  }
}

/** Whether the promise has settled yet, without waiting for it. */
function watch<T>(promise: Promise<T>): { isDone: () => boolean } {
  let isDone = false
  const settled = (): void => {
    isDone = true
  }
  promise.then(settled, settled).catch(settled)
  return { isDone: () => isDone }
}

const directWrites = (save: jest.SpyInstance): unknown[] =>
  save.mock.calls.filter(([type]) => type === EventType.Direct)

/** The empty direct room m.direct lists for Bob (case 5). */
const EMPTY_DM: Shape = { id: '!emptydm:t', createdAt: NOW - 30 * DAY }
/** An old unnamed group of two with Bob, with messages. */
const GROUP: Shape = {
  id: '!group:t',
  createdAt: NOW - 200 * DAY,
  messages: [NOW - 40 * DAY, NOW - 2 * DAY]
}
/** The direct room with Bob that holds messages, older. */
const OLD_DM: Shape = {
  id: '!olddm:t',
  createdAt: NOW - 300 * DAY,
  messages: [NOW - 60 * DAY, NOW - 50 * DAY]
}
/** An unnamed group of two with Bob, with a later message. */
const NEWER_GROUP: Shape = {
  id: '!newergroup:t',
  createdAt: NOW - 20 * DAY,
  messages: [NOW - DAY]
}
const NAMED: Shape = {
  id: '!named:t',
  name: 'Project X',
  messages: [NOW - 60_000]
}
const THREE: Shape = {
  id: '!three:t',
  members: { [BOB]: 'join', [CAROL]: 'join' },
  messages: [NOW - 120_000]
}
const WITH_CAROL: Shape = {
  id: '!withcarol:t',
  members: { [CAROL]: 'join' },
  messages: [NOW - 180_000]
}
/** An unnamed room of two with Bob that a space lists as its child. */
const CHANNEL: Shape = { id: '!channel:t', messages: [NOW - 3_600_000] }
const SPACE: Shape = {
  id: '!space:t',
  type: 'm.space',
  name: 'Team',
  members: { [CAROL]: 'join' },
  children: [CHANNEL.id]
}

/** Bob invited Alice to an unnamed room of two; she has not joined it. */
const INVITATION: Shape = {
  id: '!invitation:t',
  me: 'invite',
  messages: [NOW - 60_000]
}
/** An unnamed room of two Alice made; Bob is invited, not joined yet. */
const PENDING: Shape = {
  id: '!pending:t',
  members: { [BOB]: 'invite' },
  messages: [NOW - 60_000]
}
/** An unnamed group with Bob where Carol is invited: three people. */
const INVITED_THIRD: Shape = {
  id: '!invitedthird:t',
  members: { [BOB]: 'join', [CAROL]: 'invite' },
  messages: [NOW - 60_000]
}

describe('« Message » chooses among every candidate, whatever the list loaded (PR #1379)', () => {
  it('opens the group of two with messages the list has not loaded, not the empty DM m.direct lists (case 5)', async () => {
    const { rooms, index, create, stored } = await account({
      loaded: [EMPTY_DM, NAMED],
      unloaded: [GROUP, THREE, WITH_CAROL],
      direct: { [BOB]: [EMPTY_DM.id] }
    })

    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: true,
      roomId: GROUP.id
    })
    // One request, whether the click or the start of a small account asked it
    expect(index.asked).toBe(1)
    expect(create).not.toHaveBeenCalled()
    expect(stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
  })

  it('takes the rooms of the server copy of m.direct when the sync has not brought m.direct yet (case 7)', async () => {
    const { rooms, create } = await account({
      loaded: [NEWER_GROUP],
      unloaded: [OLD_DM],
      direct: undefined,
      serverDirect: { [BOB]: [OLD_DM.id] }
    })

    // The room of m.direct with a message comes first, though the group is newer
    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: true,
      roomId: OLD_DM.id
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('subscribes to the candidates it lacks beside the open room, never to a room that cannot be the conversation', async () => {
    const account_ = await account({
      loaded: [EMPTY_DM, NAMED],
      unloaded: [GROUP, THREE, WITH_CAROL, INVITED_THIRD],
      direct: { [BOB]: [EMPTY_DM.id] },
      // An old room of m.direct the user left: not in the index
      serverDirect: { [BOB]: [EMPTY_DM.id, '!gone:t'] }
    })
    await account_.repository.saveOpenRoom(NAMED.id)

    await account_.rooms.saveDirectRoom(BOB)

    const sets = account_.subscriptions
    expect(sets.some(set => set.has(GROUP.id))).toBe(true)
    // The open room is never dropped by the candidates
    expect(sets.every(set => set.has(NAMED.id))).toBe(true)
    for (const roomId of [
      THREE.id,
      WITH_CAROL.id,
      INVITED_THIRD.id,
      '!gone:t'
    ]) {
      expect(account_.subscribed()).not.toContain(roomId)
    }
  })

  it('never takes a channel of two that a space lists by m.space.child, though the client does not hold the space (case 13d)', async () => {
    const { rooms, create, save } = await account({
      loaded: [CHANNEL],
      unloaded: [SPACE]
    })

    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(directWrites(save))).not.toContain(CHANNEL.id)
  })

  it('never takes an invitation as a candidate, though m.direct lists it: an invitation is no room', async () => {
    const { rooms, subscribed } = await account({
      loaded: [EMPTY_DM],
      unloaded: [INVITATION],
      direct: { [BOB]: [EMPTY_DM.id, INVITATION.id] }
    })

    await rooms.saveDirectRoom(BOB)

    expect(subscribed()).not.toContain(INVITATION.id)
  })

  it('takes as a candidate a room of two where Bob is only invited yet', async () => {
    const { rooms, subscribed } = await account({
      loaded: [EMPTY_DM],
      unloaded: [PENDING],
      direct: { [BOB]: [EMPTY_DM.id] }
    })

    await rooms.saveDirectRoom(BOB)

    expect(subscribed()).toContain(PENDING.id)
  })

  it('takes a room of two again once the space removed its link (an empty m.space.child), the client not holding the space', async () => {
    const { rooms, create } = await account({
      loaded: [CHANNEL],
      unloaded: [{ ...SPACE, children: [], removedChildren: [CHANNEL.id] }]
    })

    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: true,
      roomId: CHANNEL.id
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('chooses only once the response that brings the rooms has completed, not when they show in the client', async () => {
    const { rooms, subscribed, deliver, complete, create, save } =
      await account({
        loaded: [EMPTY_DM],
        unloaded: [GROUP],
        direct: { [BOB]: [EMPTY_DM.id] },
        auto: false
      })

    const started = rooms.saveDirectRoom(BOB)
    const state = watch(started)
    await flush()
    expect(state.isDone()).toBe(false)
    expect(subscribed()).toContain(GROUP.id)

    // The SDK fills a response room by room: the group is held, the
    // response is not read whole yet
    await deliver([GROUP.id])
    await flush()
    expect(state.isDone()).toBe(false)
    expect(create).not.toHaveBeenCalled()
    expect(directWrites(save)).toEqual([])

    await complete()
    expect(await started).toEqual({ ok: true, roomId: GROUP.id })
  })

  it('is not released by a response that does not bring the rooms (the one in flight before the subscription)', async () => {
    const { rooms, subscribed, deliver, complete } = await account({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })

    const started = rooms.saveDirectRoom(BOB)
    const state = watch(started)
    await flush()
    expect(subscribed()).toContain(GROUP.id)
    await deliver([])
    await complete()
    await flush()
    expect(state.isDone()).toBe(false)

    await deliver([GROUP.id])
    await complete()
    expect(await started).toEqual({ ok: true, roomId: GROUP.id })
  })

  it('answers an error, and makes and writes nothing, when the room index cannot be read; the next click opens the room', async () => {
    const { rooms, index, create, save } = await account({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      isIndexDown: true
    })

    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(create).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()

    index.isDown = false
    expect(await rooms.saveDirectRoom(BOB)).toEqual({
      ok: true,
      roomId: GROUP.id
    })
  })

  it('answers an error, and makes and writes nothing, when the sync fails before it brings the rooms', async () => {
    const { rooms, subscribed, fail, create, save } = await account({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })

    const started = rooms.saveDirectRoom(BOB)
    await flush()
    expect(subscribed()).toContain(GROUP.id)
    fail()

    expect(await started).toEqual({ ok: false, error: 'request_failed' })
    expect(create).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })
})

// The wait ends (lead, 2026-11-21, point 1): « a candidate the index lists
// that never arrives (left meanwhile, or the server never sends it) must not
// hang the click: after a bounded time (say 20 s) saveDirectRoom /
// fetchConversationOf answer an ERROR (request_failed), never a room chosen
// without it, nothing created, nothing written to m.direct or
// app.twake.chat.direct_migrated; adoption does nothing ». It reverses the
// former « nothing for a minute, then opens ». Range pinned here: still
// waiting at 10 s, the error given by 30 s. For the links and the adoption,
// the index answered here at once: the bound is the one of the wait for the
// candidates; the wait for the background index itself has none (below,
// « the background reads follow the background index »).
const STILL_WAITING_MS = 10_000
const ENDED_BY_MS = 30_000

/** Lets the index be read with no click, as on a page left open. */
const letIndexBeRead = (): Promise<void> => jest.advanceTimersByTimeAsync(5_000)

/** The account, built under fake timers. */
async function coldAccount(
  options: Parameters<typeof account>[0]
): Promise<Account> {
  const setup = account(options)
  await jest.advanceTimersByTimeAsync(100)
  return setup
}

describe('the wait for a candidate ends in an error, never in a choice (PR #1379)', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  /** Alice clicks « Message » on Bob; the group of two is not brought. */
  async function clickOnBob(options: { auto?: boolean } = {}): Promise<{
    account_: Account
    started: Promise<unknown>
    state: { isDone: () => boolean }
  }> {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: options.auto ?? false
    })
    const started = account_.rooms.saveDirectRoom(BOB)
    return { account_, started, state: watch(started) }
  }

  it('still waits at the lower bound, and opens the room brought then', async () => {
    const { account_, started, state } = await clickOnBob()
    await jest.advanceTimersByTimeAsync(STILL_WAITING_MS)

    expect(state.isDone()).toBe(false)
    expect(account_.create).not.toHaveBeenCalled()
    expect(directWrites(account_.save)).toEqual([])

    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(100)
    expect(state.isDone()).toBe(true)
    expect(await started).toEqual({ ok: true, roomId: GROUP.id })
  })

  it('answers request_failed when the server never sends the room, and makes and writes nothing', async () => {
    const { account_, started, state } = await clickOnBob()
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)

    expect(state.isDone()).toBe(true)
    expect(await started).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.save).not.toHaveBeenCalled()
    expect(account_.stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id]
    })
    expect(account_.stored(RECORD)).toBeNull()
  })

  it('answers request_failed when the room was left after the index listed it, though responses keep coming', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] }
    })
    // Left meanwhile: the index read before still lists it
    await letIndexBeRead()
    account_.leave(GROUP.id)

    const started = account_.rooms.saveDirectRoom(BOB)
    const state = watch(started)
    // The sync lives on: a response every 5 s, read whole, without the room
    for (let at = 0; at < ENDED_BY_MS; at += 5_000) {
      await account_.deliver([])
      await account_.complete()
      await jest.advanceTimersByTimeAsync(5_000)
    }

    expect(state.isDone()).toBe(true)
    expect(await started).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.save).not.toHaveBeenCalled()
  })

  it('makes and writes nothing when the room comes after the error', async () => {
    const { account_, started, state } = await clickOnBob()
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(state.isDone()).toBe(true)
    expect(await started).toEqual({ ok: false, error: 'request_failed' })

    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)

    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.save).not.toHaveBeenCalled()
  })

  it('opens the room on the next click once it is brought', async () => {
    const { account_, started, state } = await clickOnBob()
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(state.isDone()).toBe(true)
    expect(await started).toEqual({ ok: false, error: 'request_failed' })

    await account_.deliver([GROUP.id])
    await account_.complete()
    const again = account_.rooms.saveDirectRoom(BOB)
    const answered = watch(again)
    await jest.advanceTimersByTimeAsync(100)

    expect(answered.isDone()).toBe(true)
    expect(await again).toEqual({ ok: true, roomId: GROUP.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  it('fails the links of a room of two, rather than answering without the room', async () => {
    const account_ = await coldAccount({
      loaded: [NEWER_GROUP],
      unloaded: [OLD_DM],
      direct: { [BOB]: [OLD_DM.id] },
      auto: false
    })

    const asked = account_.rooms.fetchConversationOf(NEWER_GROUP.id)
    const state = watch(asked)
    await jest.advanceTimersByTimeAsync(STILL_WAITING_MS)
    expect(state.isDone()).toBe(false)
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS - STILL_WAITING_MS)

    expect(state.isDone()).toBe(true)
    await expect(asked).rejects.toThrow()
  })

  it('adopts nothing, and never fails, when a candidate never comes, nor when it comes late', async () => {
    const account_ = await coldAccount({
      loaded: [GROUP],
      unloaded: [EMPTY_DM],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })

    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const state = watch(adoption)
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)

    expect(state.isDone()).toBe(true)
    await expect(adoption).resolves.toBeUndefined()
    await account_.deliver([EMPTY_DM.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.save).not.toHaveBeenCalled()
  })
})

describe('a room of two opened from the list, the list not loaded (saveConversationAdoption, PR #1379)', () => {
  it('adopts the group opened once it and the other candidates are brought, the client holding none of them (case 5, the side that did not click)', async () => {
    const { rooms, stored } = await account({
      loaded: [],
      unloaded: [GROUP, EMPTY_DM],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] }
    })

    await rooms.saveConversationAdoption(GROUP.id)

    expect(stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
    expect(stored(RECORD)).toEqual({ added: { [GROUP.id]: BOB } })
  })

  // Read in the background, the adoption waits for the index the list asks:
  // it ends when that index fails
  describe('the index down', () => {
    beforeEach(() => {
      jest.useFakeTimers({
        doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
      })
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('adopts nothing, and never fails, when the room index cannot be read', async () => {
      const { rooms, save } = await coldAccount({
        loaded: [GROUP],
        unloaded: [OLD_DM],
        direct: undefined,
        serverDirect: {},
        isIndexDown: true
      })

      const adoption = rooms.saveConversationAdoption(GROUP.id)
      const state = watch(adoption)
      await jest.advanceTimersByTimeAsync(ENDED_BY_MS)

      expect(state.isDone()).toBe(true)
      await expect(adoption).resolves.toBeUndefined()
      expect(save).not.toHaveBeenCalled()
    })
  })
})

describe('the links of a room of two, the list not loaded (fetchConversationOf, PR #1379)', () => {
  it('leads an old group to the conversation the list has not loaded', async () => {
    const { rooms } = await account({
      loaded: [NEWER_GROUP],
      unloaded: [OLD_DM],
      direct: { [BOB]: [OLD_DM.id] }
    })

    expect(await rooms.fetchConversationOf(NEWER_GROUP.id)).toEqual({
      peerId: BOB,
      conversationRoomId: OLD_DM.id,
      formerRoomIds: [NEWER_GROUP.id]
    })
  })

  it.each([
    ['a named room', [NAMED], NAMED.id],
    ['a room of three', [THREE], THREE.id],
    ['a channel of two a space lists', [CHANNEL, SPACE], CHANNEL.id]
  ])(
    'answers no link for %s the list has not loaded, and brings no room for it',
    async (_, unloaded, roomId) => {
      const { rooms, subscribed } = await account({ loaded: [], unloaded })

      expect(await rooms.fetchConversationOf(roomId)).toBeNull()
      expect(subscribed()).not.toContain(roomId)
    }
  )

  it('answers no link for a room the user is not in (left, or never joined)', async () => {
    const { rooms } = await account({ loaded: [NEWER_GROUP] })

    expect(await rooms.fetchConversationOf('!elsewhere:t')).toBeNull()
  })

  // Read in the background, the links wait for the index the list asks:
  // they fail when that index fails
  describe('the index down', () => {
    beforeEach(() => {
      jest.useFakeTimers({
        doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
      })
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('fails, rather than answering no link, when the room index cannot be read: the screen asks again', async () => {
      const { rooms } = await coldAccount({
        loaded: [NEWER_GROUP],
        unloaded: [OLD_DM],
        direct: { [BOB]: [OLD_DM.id] },
        isIndexDown: true
      })

      const links = rooms.fetchConversationOf(NEWER_GROUP.id)
      const state = watch(links)
      await jest.advanceTimersByTimeAsync(ENDED_BY_MS)

      expect(state.isDone()).toBe(true)
      await expect(links).rejects.toThrow()
    })
  })
})

// Lead, 2026-11-21, follow-ups of PR #1379. A click must answer far under the
// bound of the wait once nothing is left to wait for.
const AT_ONCE_MS = 1_000

const useFakeTimers = (): void => {
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
    })
  })
  afterEach(() => {
    jest.useRealTimers()
  })
}

/** Starts the click and lets the fake time run. */
async function clickAfter(
  account_: Account,
  userId: string,
  ms: number
): Promise<{ result: Promise<unknown>; isDone: () => boolean }> {
  const result = account_.rooms.saveDirectRoom(userId)
  const state = watch(result)
  await jest.advanceTimersByTimeAsync(ms)
  return { result, isDone: state.isDone }
}

// Need 1: the index is read once; a room of two the user left after it,
// here or on another device, is never sent again. The click that waited for
// it fails, the index is read again, and the next click does not wait for it.
describe('a stale room index never blocks the next click (PR #1379)', () => {
  useFakeTimers()

  it('fails the click on a room left elsewhere, reads the index again, and the next click opens the other conversation at once', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] }
    })
    await letIndexBeRead()
    account_.leave(GROUP.id)
    const askedBefore = account_.index.asked

    const first = await clickAfter(account_, BOB, ENDED_BY_MS)
    expect(first.isDone()).toBe(true)
    expect(await first.result).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.index.asked).toBeGreaterThan(askedBefore)

    const again = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(again.isDone()).toBe(true)
    expect(await again.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.subscriptions.at(-1)).not.toContain(GROUP.id)
  })

  it('makes the direct room at once on the next click when the room left was the only conversation', async () => {
    const account_ = await coldAccount({
      loaded: [],
      unloaded: [GROUP],
      direct: {}
    })
    await letIndexBeRead()
    account_.leave(GROUP.id)

    const first = await clickAfter(account_, BOB, ENDED_BY_MS)
    expect(await first.result).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.create).not.toHaveBeenCalled()

    const again = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(again.isDone()).toBe(true)
    expect(await again.result).toEqual({ ok: true, roomId: '!new:t' })
    expect(account_.create).toHaveBeenCalledTimes(1)
  })

  // Guard: a room still on the server that was only slow stays a candidate
  it('still waits for a room the fresh index lists, never answering the empty DM nor making a room instead', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })

    const first = await clickAfter(account_, BOB, ENDED_BY_MS)
    expect(await first.result).toEqual({ ok: false, error: 'request_failed' })

    const again = await clickAfter(account_, BOB, AT_ONCE_MS)
    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(AT_ONCE_MS)
    expect(again.isDone()).toBe(true)
    expect(await again.result).toEqual({ ok: true, roomId: GROUP.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  it('no longer takes a room as a candidate once a sync told the user left it, without any wait', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })
    await letIndexBeRead()
    await account_.seeLeave(GROUP.id)

    const click = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(account_.create).not.toHaveBeenCalled()
    expect(JSON.stringify(directWrites(account_.save))).not.toContain(GROUP.id)
  })

  it('ends the wait for a room as soon as a sync tells the user left it, and opens the other conversation', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })
    const click = await clickAfter(account_, BOB, 100)
    expect(account_.subscribed()).toContain(GROUP.id)

    await account_.seeLeave(GROUP.id)
    await jest.advanceTimersByTimeAsync(AT_ONCE_MS)

    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(account_.create).not.toHaveBeenCalled()
    expect(JSON.stringify(directWrites(account_.save))).not.toContain(GROUP.id)
  })

  it('never opens the direct room with messages m.direct lists once a sync told the user left it', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [OLD_DM],
      direct: { [BOB]: [EMPTY_DM.id, OLD_DM.id] },
      auto: false
    })
    await letIndexBeRead()
    await account_.seeLeave(OLD_DM.id)

    const click = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  it('ends the wait for the direct room m.direct lists as soon as a sync tells the user left it, and opens the other one', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [OLD_DM],
      direct: { [BOB]: [EMPTY_DM.id, OLD_DM.id] },
      auto: false
    })
    const click = await clickAfter(account_, BOB, 100)
    expect(account_.subscribed()).toContain(OLD_DM.id)

    await account_.seeLeave(OLD_DM.id)
    await jest.advanceTimersByTimeAsync(AT_ONCE_MS)

    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  it('does not wait for a room left and then forgotten here, which the client no longer holds', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM, GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      auto: false
    })
    await letIndexBeRead()
    await account_.seeLeave(GROUP.id)
    account_.forget(GROUP.id)
    const before = account_.subscriptions.length

    const click = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: EMPTY_DM.id })
    expect(
      account_.subscriptions.slice(before).some(set => set.has(GROUP.id))
    ).toBe(false)
    expect(account_.create).not.toHaveBeenCalled()
  })
})

// Need 2: the choice waits for the first response of the sync, then for the
// index request; neither wait may last past the bound of the click.
describe('every wait of the choice is bounded (PR #1379)', () => {
  useFakeTimers()

  it('answers request_failed, and makes and writes nothing, while the server sends no first response; the next click works once it answers', async () => {
    const account_ = await coldAccount({
      loaded: [],
      unloaded: [EMPTY_DM, GROUP],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      auto: false,
      isStalled: true
    })

    const first = await clickAfter(account_, BOB, ENDED_BY_MS)
    expect(first.isDone()).toBe(true)
    expect(await first.result).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.save).not.toHaveBeenCalled()

    // The server answers again: its first response brings the list
    await account_.deliver([EMPTY_DM.id])
    await account_.complete()
    const again = await clickAfter(account_, BOB, 100)
    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(AT_ONCE_MS)
    expect(again.isDone()).toBe(true)
    expect(await again.result).toEqual({ ok: true, roomId: GROUP.id })
  })

  it('answers request_failed, and makes and writes nothing, when the index request hangs; the next click works once it answers', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      indexDelayMs: Infinity
    })

    const first = await clickAfter(account_, BOB, ENDED_BY_MS)
    expect(first.isDone()).toBe(true)
    expect(await first.result).toEqual({ ok: false, error: 'request_failed' })
    expect(account_.create).not.toHaveBeenCalled()
    expect(account_.save).not.toHaveBeenCalled()

    account_.index.delayMs = 0
    const again = await clickAfter(account_, BOB, AT_ONCE_MS)
    expect(again.isDone()).toBe(true)
    expect(await again.result).toEqual({ ok: true, roomId: GROUP.id })
  })

  // Guard: the bound ends a wait that never ends, not a slow index
  it('opens the conversation when the index answers late, 5 s after it is asked', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] },
      indexDelayMs: 5_000
    })

    const click = await clickAfter(account_, BOB, 5_000 + AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: GROUP.id })
  })
})

/** A person with an empty direct room and an old group of two with messages. */
function rooms2(userId: string, name: string): { group: Shape; empty: Shape } {
  return {
    group: {
      id: `!group${name}:t`,
      members: { [userId]: 'join' },
      createdAt: NOW - 200 * DAY,
      messages: [NOW - 2 * DAY]
    },
    empty: {
      id: `!empty${name}:t`,
      members: { [userId]: 'join' },
      createdAt: NOW - 30 * DAY
    }
  }
}

// Need 3: the rooms subscribed for a choice are let go once it is done; the
// open room, the rooms of the search and those caught up stay.
describe('the rooms subscribed for a choice are let go once it is done (PR #1379)', () => {
  const PEOPLE = [
    { userId: BOB, ...rooms2(BOB, 'bob') },
    { userId: CAROL, ...rooms2(CAROL, 'carol') },
    { userId: DAVE, ...rooms2(DAVE, 'dave') }
  ]

  it('holds only the open room after clicks to three people', async () => {
    const account_ = await account({
      loaded: [NAMED],
      unloaded: PEOPLE.flatMap(person => [person.group, person.empty]),
      direct: Object.fromEntries(
        PEOPLE.map(person => [person.userId, [person.empty.id]])
      )
    })
    await account_.repository.saveOpenRoom(NAMED.id)

    let opened = NAMED.id
    for (const person of PEOPLE) {
      expect(await account_.rooms.saveDirectRoom(person.userId)).toEqual({
        ok: true,
        roomId: person.group.id
      })
      // Both were candidates: the empty direct room was not chosen
      expect(account_.subscribed()).toContain(person.empty.id)
      opened = person.group.id
      await account_.repository.saveOpenRoom(opened)
    }
    await flush()

    expect(account_.subscriptions.at(-1)).toEqual(new Set([opened]))
  })

  it('keeps the rooms a click still waits for when another click ends first', async () => {
    const bob = rooms2(BOB, 'bob')
    const carol = rooms2(CAROL, 'carol')
    const account_ = await account({
      loaded: [NAMED],
      unloaded: [bob.group, carol.group],
      direct: {},
      auto: false
    })
    await account_.repository.saveOpenRoom(NAMED.id)

    const toBob = account_.rooms.saveDirectRoom(BOB)
    const toCarol = account_.rooms.saveDirectRoom(CAROL)
    await flush()
    expect(account_.subscriptions.at(-1)).toContain(carol.group.id)

    await account_.deliver([bob.group.id])
    await account_.complete()
    expect(await toBob).toEqual({ ok: true, roomId: bob.group.id })
    await account_.repository.saveOpenRoom(bob.group.id)
    await flush()
    expect(account_.subscriptions.at(-1)).toContain(carol.group.id)

    await account_.deliver([carol.group.id])
    await account_.complete()
    expect(await toCarol).toEqual({ ok: true, roomId: carol.group.id })
    await account_.repository.saveOpenRoom(carol.group.id)
    await flush()
    expect(account_.subscriptions.at(-1)).toEqual(new Set([carol.group.id]))
  })

  // The catch-up waits for the index, and the list widens: the time is faked
  describe('past the window', () => {
    useFakeTimers()

    it('keeps the rooms of the search and those caught up past the window', async () => {
      // 100 recent rooms are caught up past a window of 100; the search finds
      // an old one. The list never holds the whole account: rooms stay past it
      const recent: Shape[] = Array.from({ length: 100 }, (_, i) => ({
        id: `!recent${String(i)}:t`,
        name: `Recent ${String(i)}`,
        messages: [NOW - 1_000 - i]
      }))
      const far: Shape = {
        id: '!far:t',
        name: 'Far away',
        createdAt: NOW - 400 * DAY
      }
      const account_ = await coldAccount({
        loaded: [NAMED],
        unloaded: [...recent, far, GROUP, EMPTY_DM, ...crowd(500)],
        direct: { [BOB]: [EMPTY_DM.id] },
        windowEnd: 99
      })
      // The recent rooms are caught up by themselves
      await letIndexBeRead()
      const search = account_.repository.saveRoomSearch('far')
      await jest.advanceTimersByTimeAsync(100)
      await search
      await account_.repository.saveOpenRoom(NAMED.id)
      await jest.advanceTimersByTimeAsync(100)
      const before = new Set(account_.subscriptions.at(-1))
      expect(before).toContain(far.id)
      expect(before).toContain('!recent0:t')

      const click = await clickAfter(account_, BOB, 100)
      expect(click.isDone()).toBe(true)
      expect(await click.result).toEqual({ ok: true, roomId: GROUP.id })
      expect(account_.subscribed()).toContain(EMPTY_DM.id)
      await account_.repository.saveOpenRoom(GROUP.id)
      await jest.advanceTimersByTimeAsync(100)

      expect(account_.subscriptions.at(-1)).toEqual(
        new Set([...before].filter(id => id !== NAMED.id).concat(GROUP.id))
      )
    })
  })
})

// Performance, lead, 2026-11-21 (perf e2e, 3 alternated pairs vs main): the
// room index asked 2 s after the first response landed while the list of a
// 300-room account was still widening step by step; the list showed 186 ms
// later (median 940 vs 754 ms) and held every room 1.1 s later. The need: the
// background index never competes with the widening of the list. It is asked
// once the list stopped widening (it holds min(total, ROOM_LIST_AUTO_MAX)
// rooms and no step is in flight), or with the first response when every room
// fits in the first window; never while a step is in flight. A click on
// « Message » and a search of the list ask it at once.
//
// Lead, 2026-11-21 (follow-up): only the click forces it. The links of a room
// and its adoption, read in the background when a room opens (ChatPane),
// wait for the index the list asks: a page loaded on /rooms/:id or in
// /embed/ sends no index during its first sync. A room that is not a room of
// two (a named group, a room of three, a channel whose space the client
// holds) waits for nothing: no link, no adoption, at once.

/** How soon after the response that ended the widening the index is asked. */
const INDEX_AFTER_STOP_MS = 100
/** Past the short pause the list takes before each of its steps. */
const PAST_THE_PAUSE_MS = 1_000
/** A server slow to answer a step, well past any delay after the start. */
const SLOW_STEP_MS = 10_000

/** Rooms of a large account, named: none is a conversation with Bob. */
const crowd = (count: number): Shape[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `!crowd${String(i)}:t`,
    name: `Room ${String(i)}`,
    members: { [CAROL]: 'join', [DAVE]: 'join' },
    createdAt: NOW - 400 * DAY
  }))

/**
 * Answers each step of the list as the server does, until the list stopped
 * widening; returns with the response that stopped it.
 */
async function answerSteps(account_: Account): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    const progress = await account_.repository.roomList.fetchRoomListProgress()
    if (!progress.isLoadingMore) return
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    await account_.deliver([])
    await account_.complete()
  }
  throw new Error('The list never stopped widening')
}

describe('the room index waits for the list to stop widening, and comes at once on demand', () => {
  useFakeTimers()

  /**
   * Bob: the empty direct room loaded, the group of two not, among `total`
   * rooms; each step of the list waits for a response the spec sends.
   */
  const large = (
    total: number,
    options: Partial<Parameters<typeof account>[0]> = {}
  ): Promise<Account> =>
    coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP, ...crowd(total - 2)],
      direct: { [BOB]: [EMPTY_DM.id] },
      stepDelayMs: Infinity,
      ...options
    })

  it('is asked with the first response when every room fits in the first window, and never again by itself', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] }
    })
    expect(account_.index.asked).toBe(1)

    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  it('is not asked while a step of the list is in flight, however late the server answers it', async () => {
    const account_ = await large(300)
    await jest.advanceTimersByTimeAsync(SLOW_STEP_MS)

    expect(account_.isStepInFlight()).toBe(true)
    expect(account_.index.asked).toBe(0)
  })

  it('is asked once the list of 300 rooms stopped widening, never during one of its steps', async () => {
    const account_ = await large(300)
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)

    // One request, no step of the list in flight then
    expect(account_.index.when.map(ask => ask.isStepInFlight)).toEqual([false])
    expect((account_.index.when[0]?.windowEnd ?? 0) + 1).toBeGreaterThanOrEqual(
      300
    )
    // Then never again by itself
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  it('is asked once the list stopped at its automatic maximum, the account holding more rooms', async () => {
    const account_ = await large(700)
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)

    // One request, no step of the list in flight then
    expect(account_.index.when.map(ask => ask.isStepInFlight)).toEqual([false])
    expect((account_.index.when[0]?.windowEnd ?? 0) + 1).toBeGreaterThanOrEqual(
      ROOM_LIST_AUTO_MAX
    )
    expect(
      await account_.repository.roomList.fetchRoomListProgress()
    ).toMatchObject({ total: 700, isLoadingMore: false })
  })

  it('is asked at once by « Message » clicked while the list widens, and the click opens the conversation without waiting for the list', async () => {
    const account_ = await large(300)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(account_.isStepInFlight()).toBe(true)
    expect(account_.index.asked).toBe(0)

    const click = await clickAfter(account_, BOB, 100)
    expect(account_.index.asked).toBe(1)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: GROUP.id })
    expect(account_.create).not.toHaveBeenCalled()

    // The end of the widening asks nothing more once the click asked
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  it('is not asked again by a click once the end of the widening asked it', async () => {
    const account_ = await large(300)
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(account_.index.asked).toBe(1)

    const click = await clickAfter(account_, BOB, 100)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: GROUP.id })
    // Not at the click: 2.3 s for 115 rooms on linagora.com
    expect(account_.index.asked).toBe(1)
  })

  it('lets the links of a room of two read while the list widens wait for the index the end of the widening asks, and answers then', async () => {
    const account_ = await coldAccount({
      loaded: [NEWER_GROUP],
      unloaded: [OLD_DM, ...crowd(298)],
      direct: { [BOB]: [OLD_DM.id] },
      stepDelayMs: Infinity
    })
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)

    const links = account_.rooms.fetchConversationOf(NEWER_GROUP.id)
    const state = watch(links)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    // Not asked by the read: it would compete with the widening
    expect(account_.index.asked).toBe(0)
    expect(state.isDone()).toBe(false)

    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(account_.index.when.map(ask => ask.isStepInFlight)).toEqual([false])
    expect(state.isDone()).toBe(true)
    // The banner shows then
    expect(await links).toEqual({
      peerId: BOB,
      conversationRoomId: OLD_DM.id,
      formerRoomIds: [NEWER_GROUP.id]
    })
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  it('lets the adoption of a room of two opened while the list widens wait for the index the end of the widening asks, and adopts then', async () => {
    const account_ = await coldAccount({
      loaded: [],
      unloaded: [GROUP, EMPTY_DM, ...crowd(298)],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      stepDelayMs: Infinity
    })
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)

    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const state = watch(adoption)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(account_.index.asked).toBe(0)
    expect(state.isDone()).toBe(false)
    expect(account_.save).not.toHaveBeenCalled()

    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(account_.index.when.map(ask => ask.isStepInFlight)).toEqual([false])
    expect(state.isDone()).toBe(true)
    expect(account_.stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  // A page loaded on /rooms/:id or in /embed/: ChatPane reads the links and
  // the adoption of its room before the first response of the sync
  it('sends no index during the first sync for the links and the adoption of a room opened as the page loads, and answers both once the list stopped widening', async () => {
    const account_ = await coldAccount({
      loaded: [GROUP],
      unloaded: [EMPTY_DM, ...crowd(298)],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      stepDelayMs: Infinity,
      isStalled: true
    })
    const links = account_.rooms.fetchConversationOf(GROUP.id)
    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const linksState = watch(links)
    const adoptionState = watch(adoption)
    await jest.advanceTimersByTimeAsync(2_000)

    // The first response: the first window of the list, the open room in it
    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(account_.isStepInFlight()).toBe(true)
    expect(account_.index.asked).toBe(0)
    expect(linksState.isDone()).toBe(false)
    expect(adoptionState.isDone()).toBe(false)

    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(account_.index.when.map(ask => ask.isStepInFlight)).toEqual([false])
    expect(linksState.isDone()).toBe(true)
    expect(adoptionState.isDone()).toBe(true)
    expect(await links).toEqual({
      peerId: BOB,
      conversationRoomId: GROUP.id,
      formerRoomIds: []
    })
    expect(account_.stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
  })

  // Assumed: one index for everyone; the links waiting take the one the
  // click asked rather than a second request
  it('answers the links waiting for the index with the one a click on « Message » asks', async () => {
    const account_ = await coldAccount({
      loaded: [NEWER_GROUP],
      unloaded: [OLD_DM, ...crowd(298)],
      direct: { [BOB]: [OLD_DM.id] },
      stepDelayMs: Infinity
    })
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    const links = account_.rooms.fetchConversationOf(NEWER_GROUP.id)
    const linksState = watch(links)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(account_.index.asked).toBe(0)

    const click = await clickAfter(account_, BOB, 100)
    expect(account_.index.asked).toBe(1)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: OLD_DM.id })
    expect(linksState.isDone()).toBe(true)
    expect(await links).toEqual({
      peerId: BOB,
      conversationRoomId: OLD_DM.id,
      formerRoomIds: [NEWER_GROUP.id]
    })
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(ENDED_BY_MS)
    expect(account_.index.asked).toBe(1)
  })

  it.each<[string, Shape[], string]>([
    ['a named group', [NAMED], NAMED.id],
    ['a room of three', [THREE], THREE.id],
    [
      'a channel of two whose space the client holds',
      [CHANNEL, SPACE],
      CHANNEL.id
    ]
  ])(
    'answers no link and adopts nothing at once for %s, without the index',
    async (_, loaded, roomId) => {
      const account_ = await coldAccount({
        loaded,
        unloaded: crowd(300),
        direct: {},
        stepDelayMs: Infinity
      })
      await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)

      const links = account_.rooms.fetchConversationOf(roomId)
      const adoption = account_.rooms.saveConversationAdoption(roomId)
      const linksState = watch(links)
      const adoptionState = watch(adoption)
      await jest.advanceTimersByTimeAsync(100)

      expect(linksState.isDone()).toBe(true)
      expect(await links).toBeNull()
      expect(adoptionState.isDone()).toBe(true)
      expect(account_.index.asked).toBe(0)
      expect(account_.save).not.toHaveBeenCalled()
    }
  )

  // Guard: a click that waited for the first response is not held a delay more
  it('is asked as soon as the first response comes for a click made before it', async () => {
    const account_ = await coldAccount({
      loaded: [],
      unloaded: [EMPTY_DM, GROUP],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      auto: false,
      isStalled: true
    })
    const click = await clickAfter(account_, BOB, 2_000)
    expect(account_.index.asked).toBe(0)

    // The first response brings the list
    await account_.deliver([EMPTY_DM.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(100)
    expect(account_.index.asked).toBe(1)

    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(100)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: GROUP.id })
  })
})

// Lead, 2026-11-21 (follow-up): the index is read once, but rooms keep being
// joined: from another device, an invitation answered elsewhere, a room
// another client of the user made. A room of two with a person joined after
// the index was read is a candidate at the next click and at the next read of
// the links (the index read again when needed): « Message » never makes a
// second room beside it.
//
// The ordinary join is the first case below, green before the change: the
// join is an event, the window brings the room, the client holds it. The
// other two pin a narrower state: on an account over the automatic maximum,
// the room joined is counted by a response (`lists.all.count`) but not
// brought by it (pushed back out of the window by newer events before this
// client's next response). Assumed: the count is what tells the index stale.
describe('the room index sees the rooms joined after it was read', () => {
  useFakeTimers()

  const ERIN = '@erin:t'
  /** A room of two with Erin, its last message a year ago. */
  const OLD_PAIR: Shape = {
    id: '!oldpair:t',
    members: { [ERIN]: 'join' },
    createdAt: NOW - 500 * DAY,
    messages: [NOW - 450 * DAY]
  }
  /** A room of two with Erin another client of the user just made. */
  const NEW_PAIR: Shape = {
    id: '!newpair:t',
    members: { [ERIN]: 'join' },
    createdAt: NOW - 60_000,
    messages: [NOW - 30_000]
  }

  // Faithful case: the sync brings the new room, the client holds it
  it('opens the room of two another client made after the index was read, brought by the sync', async () => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP],
      direct: { [BOB]: [EMPTY_DM.id] }
    })
    expect(account_.index.asked).toBe(1)

    account_.join(NEW_PAIR)
    await account_.deliver([NEW_PAIR.id])
    await account_.complete()

    const click = await clickAfter(account_, ERIN, AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: NEW_PAIR.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  /** An account over the automatic maximum, its list stopped widening. */
  const settled = async (): Promise<Account> => {
    const account_ = await coldAccount({
      loaded: [EMPTY_DM],
      unloaded: [GROUP, ...crowd(698)],
      direct: { [BOB]: [EMPTY_DM.id] },
      stepDelayMs: Infinity
    })
    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(account_.index.asked).toBe(1)
    return account_
  }

  it('opens the old room of two joined after the index was read, the sync counting it without bringing it, and makes no room', async () => {
    const account_ = await settled()
    account_.join(OLD_PAIR)
    // A response of the sync: the list counts one room more
    await account_.deliver([])
    await account_.complete()

    const click = await clickAfter(account_, ERIN, AT_ONCE_MS)
    expect(click.isDone()).toBe(true)
    expect(await click.result).toEqual({ ok: true, roomId: OLD_PAIR.id })
    expect(account_.create).not.toHaveBeenCalled()
  })

  it('reads the links of the old room of two joined after the index was read', async () => {
    const account_ = await settled()
    account_.join(OLD_PAIR)
    await account_.deliver([])
    await account_.complete()

    const links = account_.rooms.fetchConversationOf(OLD_PAIR.id)
    const state = watch(links)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    // The next response of the sync, as a long poll brings within 30 s
    await account_.deliver([])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(STILL_WAITING_MS - PAST_THE_PAUSE_MS)

    expect(state.isDone()).toBe(true)
    expect(await links).toEqual({
      peerId: ERIN,
      conversationRoomId: OLD_PAIR.id,
      formerRoomIds: []
    })
  })
})

// Lead, 2026-11-21 (follow-up of D774): the links of a room and its adoption,
// read in the background when a room opens, wait for the background index,
// asked only once the room list stopped widening: on a big or slow account
// later than 20 s after the open (local e2e: banner at 7.2 s on 486 rooms;
// linagora.com: the index alone 2.3 s). They carry no deadline of their own:
// they settle when that index answers (the link, the adoption, as usual) or
// fails (the links reject, the adoption does nothing). The click on
// « Message » keeps its bound (pinned above).
describe('the background reads follow the background index, with no deadline of their own', () => {
  useFakeTimers()

  /** Past the bound of a click (20 s), counted from the open. */
  const LATE = [25_000, 40_000]

  it.each(LATE)(
    'shows the link of an old group of two once the index answers, %i ms after the room opened',
    async lateMs => {
      const account_ = await coldAccount({
        loaded: [NEWER_GROUP],
        unloaded: [OLD_DM],
        direct: { [BOB]: [OLD_DM.id] },
        indexDelayMs: lateMs
      })

      const links = account_.rooms.fetchConversationOf(NEWER_GROUP.id)
      const state = watch(links)
      await jest.advanceTimersByTimeAsync(lateMs - AT_ONCE_MS)
      expect(state.isDone()).toBe(false)

      await jest.advanceTimersByTimeAsync(2 * AT_ONCE_MS)
      expect(state.isDone()).toBe(true)
      expect(await links).toEqual({
        peerId: BOB,
        conversationRoomId: OLD_DM.id,
        formerRoomIds: [NEWER_GROUP.id]
      })
    }
  )

  it.each(LATE)(
    'adopts the group of two opened once the index answers, %i ms after the room opened',
    async lateMs => {
      const account_ = await coldAccount({
        loaded: [GROUP],
        unloaded: [EMPTY_DM],
        direct: undefined,
        serverDirect: { [BOB]: [EMPTY_DM.id] },
        indexDelayMs: lateMs
      })

      const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
      const state = watch(adoption)
      await jest.advanceTimersByTimeAsync(lateMs - AT_ONCE_MS)
      expect(state.isDone()).toBe(false)
      expect(account_.save).not.toHaveBeenCalled()

      await jest.advanceTimersByTimeAsync(2 * AT_ONCE_MS)
      expect(state.isDone()).toBe(true)
      expect(account_.stored(EventType.Direct)).toEqual({
        [BOB]: [EMPTY_DM.id, GROUP.id]
      })
      expect(account_.stored(RECORD)).toEqual({ added: { [GROUP.id]: BOB } })
    }
  )

  // A server silent for 40 s asks no index: they wait, then follow it
  it('lets the links and the adoption wait while the server sends no first response, and answers both once it does, 40 s later', async () => {
    const account_ = await coldAccount({
      loaded: [],
      unloaded: [GROUP, EMPTY_DM],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      auto: false,
      isStalled: true
    })

    const links = account_.rooms.fetchConversationOf(GROUP.id)
    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const linksState = watch(links)
    const adoptionState = watch(adoption)
    await jest.advanceTimersByTimeAsync(40_000)
    expect(linksState.isDone()).toBe(false)
    expect(adoptionState.isDone()).toBe(false)
    expect(account_.save).not.toHaveBeenCalled()

    // The first response brings the open room; the index is asked with it
    await account_.deliver([GROUP.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(100)
    await account_.deliver([EMPTY_DM.id])
    await account_.complete()
    await jest.advanceTimersByTimeAsync(AT_ONCE_MS)

    expect(linksState.isDone()).toBe(true)
    expect(await links).toEqual({
      peerId: BOB,
      conversationRoomId: GROUP.id,
      formerRoomIds: []
    })
    expect(adoptionState.isDone()).toBe(true)
    expect(account_.stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
  })

  /** 300 rooms; the group of two open, the empty DM of Bob not loaded. */
  const slowList = (): Promise<Account> =>
    coldAccount({
      loaded: [GROUP],
      unloaded: [EMPTY_DM, ...crowd(298)],
      direct: undefined,
      serverDirect: { [BOB]: [EMPTY_DM.id] },
      stepDelayMs: Infinity
    })

  it('shows the link and adopts the room once the list stops widening 30 s after the open, and the index it asks answers', async () => {
    const account_ = await slowList()
    const links = account_.rooms.fetchConversationOf(GROUP.id)
    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const linksState = watch(links)
    const adoptionState = watch(adoption)
    await jest.advanceTimersByTimeAsync(30_000)
    expect(account_.index.asked).toBe(0)
    expect(linksState.isDone()).toBe(false)
    expect(adoptionState.isDone()).toBe(false)

    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS + AT_ONCE_MS)

    expect(account_.index.asked).toBe(1)
    expect(linksState.isDone()).toBe(true)
    expect(await links).toEqual({
      peerId: BOB,
      conversationRoomId: GROUP.id,
      formerRoomIds: []
    })
    expect(adoptionState.isDone()).toBe(true)
    expect(account_.stored(EventType.Direct)).toEqual({
      [BOB]: [EMPTY_DM.id, GROUP.id]
    })
  })

  it('fails the links and adopts nothing when the index the end of the widening asks fails, 30 s after the open, not before', async () => {
    const account_ = await slowList()
    account_.index.isDown = true
    const links = account_.rooms.fetchConversationOf(GROUP.id)
    const adoption = account_.rooms.saveConversationAdoption(GROUP.id)
    const linksState = watch(links)
    const adoptionState = watch(adoption)
    await jest.advanceTimersByTimeAsync(30_000)
    expect(linksState.isDone()).toBe(false)
    expect(adoptionState.isDone()).toBe(false)

    await answerSteps(account_)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS + AT_ONCE_MS)

    expect(account_.index.asked).toBeGreaterThanOrEqual(1)
    expect(linksState.isDone()).toBe(true)
    await expect(links).rejects.toThrow()
    expect(adoptionState.isDone()).toBe(true)
    await expect(adoption).resolves.toBeUndefined()
    expect(account_.save).not.toHaveBeenCalled()
  })
})
