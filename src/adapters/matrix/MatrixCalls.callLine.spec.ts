// The caller's client writes one event when its call ends (Clément,
// 2026-11-13): `app.twake.chat.call`, in the clear like the ring (D108), with
// `intent`, `started_ts` (the ring), `answered_ts` (when someone else joined,
// absent when nobody did), `ended_ts` (when the caller leaves) and
// `m.relates_to` (m.reference to the ring). The callee never writes it.
import { EventEmitter } from 'node:events'

import { MatrixEvent, Method } from 'matrix-js-sdk'
import { MatrixRTCSessionEvent } from 'matrix-js-sdk/lib/matrixrtc'

import { CALL_MEMBER_TYPE } from '@/domain/extensions'

import { MatrixCalls } from './MatrixCalls'

const ROOM_ID = '!room:server'
const ME = '@me:server'
const BOB = '@bob:server'
const CALL = 'app.twake.chat.call'

const member = (userId: string, createdAt: number): MatrixEvent =>
  new MatrixEvent({
    type: CALL_MEMBER_TYPE,
    sender: userId,
    state_key: `_${userId}_D`,
    content: {
      application: 'm.call',
      call_id: '',
      device_id: 'D',
      created_ts: createdAt,
      expires: 3_600_000
    }
  })

function setup(): {
  calls: MatrixCalls
  session: EventEmitter & {
    sendNotificationEvent?: (c: Record<string, unknown>) => Promise<unknown>
  }
  members: MatrixEvent[]
  now: jest.SpyInstance
  written: () => { method: unknown; path: string; body: unknown }[]
} {
  const members: MatrixEvent[] = []
  const session = Object.assign(new EventEmitter(), {
    joinRTCSession: jest.fn(),
    leaveRoomSession: jest.fn(() => Promise.resolve(true)),
    isJoined: () => false
  })
  const room = {
    roomId: ROOM_ID,
    getLiveTimeline: () => ({
      getState: () => ({
        maySendStateEvent: () => true,
        getStateEvents: () => members
      })
    })
  }
  const authedRequest = jest.fn(
    (method: unknown, path: string, _query?: unknown, _body?: unknown) =>
      Promise.resolve({ event_id: path.includes('/send/') ? '$ring' : '$x' })
  )
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn(), getRoomSession: () => session },
    getRoom: () => room,
    getRooms: () => [room],
    getCrypto: () => undefined,
    getUserId: () => ME,
    getDeviceId: () => 'DEVICE',
    makeTxnId: () => 'txn',
    http: { authedRequest }
  } as never
  return {
    calls: new MatrixCalls(client, () => Promise.resolve(null)),
    session,
    members,
    now: jest.spyOn(Date, 'now'),
    written: () =>
      authedRequest.mock.calls
        .filter(([, path]) => path.includes(`/send/${CALL}/`))
        .map(([method, path, , body]) => ({ method, path, body }))
  }
}

const options = (
  isVideo: boolean
): { isVideo: boolean; isRinging: boolean; isEncrypted: boolean } => ({
  isVideo,
  isRinging: true,
  isEncrypted: false
})

/** The caller joins and rings: what the SDK does once the first member joined. */
async function startCall(
  s: ReturnType<typeof setup>,
  isVideo: boolean,
  at: number
): Promise<void> {
  s.now.mockReturnValue(at)
  await s.calls.saveJoin(ROOM_ID, 'https://focus', options(isVideo))
  await s.session.sendNotificationEvent?.({
    notification_type: 'ring',
    sender_ts: at,
    lifetime: 60_000,
    'm.call.intent': isVideo ? 'video' : 'audio',
    'm.mentions': { room: true }
  })
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('the line of a call, written by its caller', () => {
  it('after an answered call, tells when it was answered and when it ended', async () => {
    const s = setup()
    await startCall(s, true, 1_000)
    s.now.mockReturnValue(5_000)
    s.members.push(member(ME, 1_000), member(BOB, 5_000))
    s.session.emit(MatrixRTCSessionEvent.MembershipsChanged)

    s.now.mockReturnValue(65_000)
    await s.calls.saveLeave(ROOM_ID)

    const [sent, ...others] = s.written()
    expect(others).toEqual([])
    expect(sent?.method).toBe(Method.Put)
    expect(sent?.body).toStrictEqual({
      intent: 'video',
      started_ts: 1_000,
      answered_ts: 5_000,
      ended_ts: 65_000,
      'm.relates_to': { rel_type: 'm.reference', event_id: '$ring' }
    })
  })

  it('keeps the answer when the callee leaves before the caller', async () => {
    const s = setup()
    await startCall(s, false, 1_000)
    s.now.mockReturnValue(5_000)
    s.members.push(member(ME, 1_000), member(BOB, 5_000))
    s.session.emit(MatrixRTCSessionEvent.MembershipsChanged)
    s.now.mockReturnValue(8_000)
    s.members.splice(1, 1)
    s.session.emit(MatrixRTCSessionEvent.MembershipsChanged)

    s.now.mockReturnValue(65_000)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()[0]?.body).toMatchObject({
      intent: 'audio',
      answered_ts: 5_000,
      ended_ts: 65_000
    })
  })

  it('after a ring nobody answered, has no answered_ts', async () => {
    const s = setup()
    await startCall(s, true, 1_000)
    s.members.push(member(ME, 1_000))

    s.now.mockReturnValue(30_000)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()[0]?.body).toStrictEqual({
      intent: 'video',
      started_ts: 1_000,
      ended_ts: 30_000,
      'm.relates_to': { rel_type: 'm.reference', event_id: '$ring' }
    })
  })

  it('is sent once for a call, even when the caller leaves twice', async () => {
    const s = setup()
    await startCall(s, true, 1_000)
    s.now.mockReturnValue(30_000)
    await s.calls.saveLeave(ROOM_ID)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()).toHaveLength(1)
  })

  it('is never written by someone who joined a call without ringing it', async () => {
    const s = setup()
    s.now.mockReturnValue(1_000)
    await s.calls.saveJoin(ROOM_ID, 'https://focus', {
      isVideo: true,
      isRinging: false,
      isEncrypted: false
    })
    s.members.push(member(BOB, 500), member(ME, 1_000))
    s.session.emit(MatrixRTCSessionEvent.MembershipsChanged)
    s.now.mockReturnValue(65_000)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()).toEqual([])
  })

  it('is never written by a user who rang an earlier call of the room and later only joined one', async () => {
    const s = setup()
    await startCall(s, true, 1_000)
    s.now.mockReturnValue(30_000)
    await s.calls.saveLeave(ROOM_ID)

    s.now.mockReturnValue(100_000)
    await s.calls.saveJoin(ROOM_ID, 'https://focus', {
      isVideo: true,
      isRinging: false,
      isEncrypted: false
    })
    s.now.mockReturnValue(130_000)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()).toHaveLength(1)
  })

  it('is never written for an old ring that never ended, once the user only joins another call', async () => {
    const s = setup()
    await startCall(s, true, 1_000)

    s.now.mockReturnValue(100_000)
    await s.calls.saveJoin(ROOM_ID, 'https://focus', {
      isVideo: true,
      isRinging: false,
      isEncrypted: false
    })
    s.members.push(member(BOB, 90_000), member(ME, 100_000))
    s.session.emit(MatrixRTCSessionEvent.MembershipsChanged)
    s.now.mockReturnValue(130_000)
    await s.calls.saveLeave(ROOM_ID)

    expect(s.written()).toEqual([])
  })
})
