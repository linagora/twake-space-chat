import { EventEmitter } from 'node:events'

import {
  ClientEvent,
  MatrixEvent,
  RoomStateEvent,
  SyncState
} from 'matrix-js-sdk'
import { MatrixRTCSessionEvent } from 'matrix-js-sdk/lib/matrixrtc'

import { CALL_MEMBER_TYPE } from '@/domain/extensions'

import { MatrixCalls } from './MatrixCalls'
import { readDeclinedRing } from './callRing'

const decline = (type: string, content: Record<string, unknown>): MatrixEvent =>
  new MatrixEvent({ type, content, sender: '@bob:t', event_id: '$d' })

describe('readDeclinedRing', () => {
  const content = {
    'm.relates_to': { rel_type: 'm.reference', event_id: '$r' }
  }

  it('reads the ring a decline answers, under both names', () => {
    expect(
      readDeclinedRing(decline('org.matrix.msc4310.rtc.decline', content))
    ).toBe('$r')
    expect(readDeclinedRing(decline('m.rtc.decline', content))).toBe('$r')
  })

  it('leaves out other events, and a decline of nothing', () => {
    expect(readDeclinedRing(decline('m.room.message', content))).toBeNull()
    expect(readDeclinedRing(decline('m.rtc.decline', {}))).toBeNull()
  })
})

const ROOM_ID = '!room:server'
const JOIN = { isVideo: true, isRinging: false, isEncrypted: false }
/** A device without crypto: the state of the room alone tells its encryption. */
const NO_CRYPTO = { getCrypto: () => undefined }

/** A client with one room, whose call session lasts as the SDK keeps it. */
function callsWithSession({ mayJoin = true, hasRoom = true } = {}): {
  calls: MatrixCalls
  session: EventEmitter
} {
  const session = Object.assign(new EventEmitter(), {
    joinRTCSession: jest.fn(),
    isJoined: () => false
  })
  const room = {
    roomId: ROOM_ID,
    getLiveTimeline: () => ({
      getState: () => ({ maySendStateEvent: () => mayJoin })
    })
  }
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn(), getRoomSession: () => session },
    getRoom: () => (hasRoom ? room : null),
    ...NO_CRYPTO,
    getUserId: () => '@me:server',
    getDeviceId: () => 'DEVICE'
  } as never
  return {
    calls: new MatrixCalls(client, () => Promise.resolve(null)),
    session
  }
}

describe('the calls of a room joined again', () => {
  test('a change of the members tells once, whatever the calls before', async () => {
    const { calls, session } = callsWithSession()
    const listener = jest.fn()
    calls.subscribe(listener)

    await calls.saveJoin(ROOM_ID, 'https://focus', JOIN)
    await calls.saveJoin(ROOM_ID, 'https://focus', JOIN)
    await calls.saveJoin(ROOM_ID, 'https://focus', JOIN)
    session.emit(MatrixRTCSessionEvent.MembershipsChanged)

    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('joining the call of a room', () => {
  test('a room the client does not know: not found', async () => {
    const { calls } = callsWithSession({ hasRoom: false })

    expect(await calls.saveJoin(ROOM_ID, 'https://focus', JOIN)).toEqual({
      ok: false,
      error: 'room_not_found'
    })
  })

  test('a room that keeps calls to moderators: no permission', async () => {
    const { calls } = callsWithSession({ mayJoin: false })

    expect(await calls.saveJoin(ROOM_ID, 'https://focus', JOIN)).toEqual({
      ok: false,
      error: 'no_permission'
    })
  })
})

const NOW = 1_700_000_000_000
const ALICE = '@alice:server'

/** The membership of Alice's device, created 10 s before now. */
const aliceInCall = (expires?: number): MatrixEvent =>
  new MatrixEvent({
    type: CALL_MEMBER_TYPE,
    sender: ALICE,
    state_key: `_${ALICE}_PHONE`,
    room_id: ROOM_ID,
    event_id: '$alice',
    origin_server_ts: NOW - 10_000,
    content: {
      application: 'm.call',
      call_id: '',
      device_id: 'PHONE',
      created_ts: NOW - 10_000,
      ...(expires === undefined ? {} : { expires })
    }
  })

const ENCRYPTION = new MatrixEvent({
  type: 'm.room.encryption',
  state_key: '',
  room_id: ROOM_ID,
  event_id: '$encryption',
  content: { algorithm: 'm.megolm.v1.aes-sha2' }
})

/** A client whose one room holds these call memberships. */
function callsOfRoom(
  members: MatrixEvent[],
  { isSynced = false, isEncrypted = false } = {}
): { calls: MatrixCalls; client: EventEmitter } {
  const encryption = isEncrypted ? [ENCRYPTION] : []
  const room = {
    roomId: ROOM_ID,
    hasEncryptionStateEvent: () => isEncrypted,
    getLiveTimeline: () => ({
      getState: () => ({
        getStateEvents: (type: string, stateKey?: string) => {
          if (type === CALL_MEMBER_TYPE) return members
          if (type !== 'm.room.encryption') return []
          return stateKey === undefined ? encryption : (encryption[0] ?? null)
        }
      }),
      getEvents: () => []
    })
  }
  const client = Object.assign(new EventEmitter(), {
    isInitialSyncComplete: () => isSynced,
    matrixRTC: Object.assign(new EventEmitter(), {
      getRoomSession: () => ({ isJoined: () => false })
    }),
    getRoom: () => room,
    getRooms: () => [room],
    ...NO_CRYPTO,
    getUserId: () => '@me:server',
    getDeviceId: () => 'DEVICE',
    sendStateEvent: jest.fn(() => Promise.resolve())
  })
  return {
    calls: new MatrixCalls(client as never, () => Promise.resolve(null)),
    client
  }
}

// Issue #1043: a page closed or crashed mid-call leaves its membership,
// which only expires; the room kept showing one person in the call
describe('a call whose last membership expires', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('tells the screens at that moment, with nobody left in the call', async () => {
    const membership = aliceInCall(30_000)
    const { calls, client } = callsOfRoom([membership])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, membership)
    listener.mockClear()

    jest.advanceTimersByTime(19_999)
    expect(listener).not.toHaveBeenCalled()
    expect(await calls.fetchCallMembers(ROOM_ID)).toHaveLength(1)

    jest.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])

    jest.advanceTimersByTime(60 * 60 * 1000)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a call going on when the session starts ends too', async () => {
    const { calls, client } = callsOfRoom([aliceInCall(30_000)])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(ClientEvent.Sync, SyncState.Prepared)
    listener.mockClear()

    jest.advanceTimersByTime(20_000)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])
  })

  test('a call going on before the calls were read ends too', async () => {
    const { calls } = callsOfRoom([aliceInCall(30_000)], { isSynced: true })
    const listener = jest.fn()
    calls.subscribe(listener)

    jest.advanceTimersByTime(20_000)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
  })
})

/** The default life of a membership without `expires` (DEFAULT_EXPIRE_DURATION of matrix-js-sdk, MSC4143). */
const FOUR_HOURS = 4 * 60 * 60 * 1000

/** A membership another member wrote by hand, with the flag of the old rule (D30). */
const forgedMembership = ({
  createdAt,
  isEncrypted = false
}: {
  createdAt: number
  isEncrypted?: boolean
}): MatrixEvent =>
  new MatrixEvent({
    type: CALL_MEMBER_TYPE,
    sender: ALICE,
    state_key: `_${ALICE}_X`,
    room_id: ROOM_ID,
    event_id: '$forged',
    origin_server_ts: NOW - 10_000,
    content: {
      device_id: 'X',
      'app.twake.encrypted': isEncrypted,
      created_ts: createdAt
    }
  })

// Issue #1374: a membership without `expires` was in the call for ever
describe('a call membership without expiry', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('is in the call for 4 h after it was created, then no longer', async () => {
    // Alice's membership was created 10 s before now
    const { calls } = callsOfRoom([aliceInCall()])

    jest.setSystemTime(NOW - 10_000 + FOUR_HOURS - 1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toHaveLength(1)
    expect(await calls.fetchActiveCallRoomIds()).toEqual([ROOM_ID])

    jest.setSystemTime(NOW - 10_000 + FOUR_HOURS)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])
  })

  test('tells the screens when its 4 h are over, once', async () => {
    const membership = aliceInCall()
    const { calls, client } = callsOfRoom([membership])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, membership)
    listener.mockClear()

    jest.advanceTimersByTime(FOUR_HOURS - 10_000 - 1)
    expect(listener).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])

    jest.advanceTimersByTime(24 * 60 * 60 * 1000)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('created long ago, as the forged one of the issue, is not in the call', async () => {
    const { calls } = callsOfRoom([forgedMembership({ createdAt: 1 })])

    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])
  })
})

// Issue #1374: a member's membership turned the calls of an encrypted room
// to clear media. The room decides, always (D430)
describe('the encryption of a call', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('is on in an encrypted room, whatever the oldest membership says', async () => {
    const { calls } = callsOfRoom([forgedMembership({ createdAt: 1 })], {
      isEncrypted: true
    })

    expect(await calls.fetchCallEncryption(ROOM_ID)).toBe(true)
  })

  test('is on in an encrypted room, whatever a member in the call now says', async () => {
    const { calls } = callsOfRoom(
      [forgedMembership({ createdAt: NOW - 10_000 })],
      { isEncrypted: true }
    )

    expect(await calls.fetchCallEncryption(ROOM_ID)).toBe(true)
  })

  test('is off in a room in the clear, whatever a member in the call now says', async () => {
    const { calls } = callsOfRoom([
      forgedMembership({ createdAt: NOW - 10_000, isEncrypted: true })
    ])

    expect(await calls.fetchCallEncryption(ROOM_ID)).toBe(false)
  })
})

// Issue #1378: a membership dated ahead of the server stayed in the call for
// as long as it said. It starts when the server received it at the latest:
// min(created_ts, origin_server_ts), as a ring counts from its sender_ts
describe('a call membership dated ahead of the server', () => {
  /** The server received it 10 s before now; it says it was made in a year. */
  const RECEIVED = NOW - 10_000
  const IN_A_YEAR = NOW + 365 * 24 * 60 * 60 * 1000

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('has joined when the server received it, not at the date it says', async () => {
    const { calls } = callsOfRoom([forgedMembership({ createdAt: IN_A_YEAR })])

    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([
      expect.objectContaining({ userId: ALICE, joinedAt: RECEIVED })
    ])
  })

  test('leaves the call 4 h after the server received it', async () => {
    const { calls } = callsOfRoom([forgedMembership({ createdAt: IN_A_YEAR })])

    jest.setSystemTime(RECEIVED + FOUR_HOURS)

    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])
  })

  test('tells the screens when those 4 h are over', async () => {
    const membership = forgedMembership({ createdAt: IN_A_YEAR })
    const { calls, client } = callsOfRoom([membership])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, membership)
    listener.mockClear()

    jest.advanceTimersByTime(FOUR_HOURS - 10_000)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
  })

  test('a membership renewed by its device still counts from when it was made', async () => {
    // Sent again 10 s ago (MSC4143 renewal), made 3 h before: in the call for 1 h more
    const { calls } = callsOfRoom([
      forgedMembership({ createdAt: NOW - 3 * 60 * 60 * 1000 })
    ])

    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([
      expect.objectContaining({ joinedAt: NOW - 3 * 60 * 60 * 1000 })
    ])
    jest.setSystemTime(NOW + 60 * 60 * 1000)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
  })
})

/** A membership of Alice's device that says it lasts this long, last sent by its device at `sentAt`. */
const longMembership = ({
  createdAt,
  expires,
  sentAt
}: {
  createdAt: number
  expires: number
  sentAt: number
}): MatrixEvent =>
  new MatrixEvent({
    type: CALL_MEMBER_TYPE,
    sender: ALICE,
    state_key: `_${ALICE}_PHONE`,
    room_id: ROOM_ID,
    event_id: '$long',
    origin_server_ts: sentAt,
    content: {
      application: 'm.call',
      call_id: '',
      device_id: 'PHONE',
      created_ts: createdAt,
      expires
    }
  })

const HOUR = 60 * 60 * 1000

// Issue #1378: an honest created_ts with a huge `expires` kept a device that
// stopped renewing in the call for years. A device renews its membership
// before DEFAULT_EXPIRE_DURATION of matrix-js-sdk (4 h,
// node_modules/matrix-js-sdk/src/matrixrtc/CallMembership.ts:37,
// MembershipManager.ts:199); one not sent again for 4 h is gone
describe('a call membership with a huge expiry', () => {
  const SENT = NOW - 10_000
  const TEN_YEARS = 10 * 365 * 24 * HOUR

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('leaves the call 4 h after its device last sent it', async () => {
    const { calls } = callsOfRoom([
      longMembership({ createdAt: SENT, expires: TEN_YEARS, sentAt: SENT })
    ])

    jest.setSystemTime(SENT + FOUR_HOURS - 1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toHaveLength(1)

    jest.setSystemTime(SENT + FOUR_HOURS)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([])
  })

  test('tells the screens when those 4 h are over', async () => {
    const membership = longMembership({
      createdAt: SENT,
      expires: TEN_YEARS,
      sentAt: SENT
    })
    const { calls, client } = callsOfRoom([membership])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, membership)
    listener.mockClear()

    jest.advanceTimersByTime(FOUR_HOURS - 10_000 - 1)
    expect(listener).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([])
  })

  test('a long call its device keeps renewing still counts', async () => {
    // Made 6 h ago for 8 h, sent again 1 h ago: in the call for 2 h more
    const { calls } = callsOfRoom([
      longMembership({
        createdAt: NOW - 6 * HOUR,
        expires: 8 * HOUR,
        sentAt: NOW - HOUR
      })
    ])

    expect(await calls.fetchCallMembers(ROOM_ID)).toEqual([
      expect.objectContaining({ userId: ALICE, joinedAt: NOW - 6 * HOUR })
    ])
    expect(await calls.fetchActiveCallRoomIds()).toEqual([ROOM_ID])
  })
})

// Real run, 2026-12-10: Bob got Alice's membership ~60 ms before her quiet
// notification, and the fallback « a direct call rings » flashed. It waits
// a grace (RING_FALLBACK_GRACE_MS = 2 s) after the other joined, and nothing
// else wakes the client then: the adapter tells its listeners.
describe('a call membership of another user, just created, with no ring', () => {
  const fresh = new MatrixEvent({
    type: CALL_MEMBER_TYPE,
    sender: ALICE,
    state_key: `_${ALICE}_PHONE`,
    room_id: ROOM_ID,
    event_id: '$fresh',
    origin_server_ts: NOW - 500,
    content: {
      application: 'm.call',
      call_id: '',
      device_id: 'PHONE',
      created_ts: NOW - 500
    }
  })

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('tells the screens when the 2 s grace of the fallback ends, once', () => {
    const { calls, client } = callsOfRoom([fresh])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, fresh)
    listener.mockClear()

    // created 500 ms ago: the grace ends in 1 500 ms
    jest.advanceTimersByTime(1_499)
    expect(listener).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(60 * 60 * 1000)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
