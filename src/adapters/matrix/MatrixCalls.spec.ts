import { EventEmitter } from 'node:events'

import { MatrixEvent } from 'matrix-js-sdk'
import { MatrixRTCSessionEvent } from 'matrix-js-sdk/lib/matrixrtc'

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
