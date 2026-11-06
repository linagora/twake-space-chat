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

/** A client whose one room holds these call memberships. */
function callsOfRoom(
  members: MatrixEvent[],
  { isSynced = false } = {}
): { calls: MatrixCalls; client: EventEmitter } {
  const room = {
    roomId: ROOM_ID,
    getLiveTimeline: () => ({
      getState: () => ({
        getStateEvents: (type: string) =>
          type === CALL_MEMBER_TYPE ? members : []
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

  test('a membership without expiry tells nothing, however long it lasts', async () => {
    const membership = aliceInCall()
    const { calls, client } = callsOfRoom([membership])
    const listener = jest.fn()
    calls.subscribe(listener)
    client.emit(RoomStateEvent.Events, membership)
    listener.mockClear()

    jest.advanceTimersByTime(24 * 60 * 60 * 1000)

    expect(listener).not.toHaveBeenCalled()
    expect(await calls.fetchCallMembers(ROOM_ID)).toHaveLength(1)
  })
})
