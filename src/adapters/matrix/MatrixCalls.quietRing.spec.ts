import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { CALL_MEMBER_TYPE } from '@/domain/extensions'

import { MatrixCalls } from './MatrixCalls'

/*
 * Need of 2026-12-10 (Clément): a call Alice started « Without ringing »
 * (MSC4075 `notification`, legacy `notify`) must reach Bob's client as a
 * known quiet ring, or it falls back to « a direct call rings ». Port shape
 * assumed: `CallRing.isQuiet: true`, `until` = send time + 120 s.
 */
const NOW = 1_700_000_000_000
const ROOM_ID = '!room:server'
const ALICE = '@alice:server'
const ME = '@me:server'

const membership = new MatrixEvent({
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
    created_ts: NOW - 10_000
  }
})

const notification = (
  type: string,
  content: Record<string, unknown>,
  { sender = ALICE, id = '$n', at = NOW - 5_000 } = {}
): MatrixEvent =>
  new MatrixEvent({
    type,
    sender,
    room_id: ROOM_ID,
    event_id: id,
    origin_server_ts: at,
    content: { sender_ts: at, ...content }
  })

const QUIET = notification(EventType.RTCNotification, {
  notification_type: 'notification'
})
const LEGACY_QUIET = notification(EventType.CallNotify, {
  notify_type: 'notify'
})

function callsWith(timeline: MatrixEvent[]): MatrixCalls {
  const room = {
    roomId: ROOM_ID,
    hasEncryptionStateEvent: () => false,
    getLiveTimeline: () => ({
      getState: () => ({
        getStateEvents: (type: string) =>
          type === CALL_MEMBER_TYPE ? [membership] : []
      }),
      getEvents: () => timeline
    })
  }
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn(), getRoomSession: () => ({}) },
    getRoom: () => room,
    getRooms: () => [room],
    getCrypto: () => undefined,
    getUserId: () => ME,
    getDeviceId: () => 'DEVICE'
  } as never
  return new MatrixCalls(client, () => Promise.resolve(null))
}

describe('the rings of calls started without ringing', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it.each([
    ['notification_type: notification', QUIET],
    ['legacy m.call.notify, notify_type: notify', LEGACY_QUIET]
  ])(
    'a call going on, quiet notification of another (%s): a quiet ring',
    async (_name, event) => {
      expect(await callsWith([event]).fetchRings()).toEqual([
        {
          roomId: ROOM_ID,
          eventId: event.getId(),
          until: NOW - 5_000 + 120_000,
          isDeclined: false,
          isQuiet: true
        }
      ])
    }
  )

  it('a quiet notification of the user: no ring', async () => {
    const own = notification(
      EventType.RTCNotification,
      { notification_type: 'notification' },
      { sender: ME }
    )

    expect(await callsWith([own]).fetchRings()).toEqual([])
  })

  it('a later ring in the same room replaces it: a ring without isQuiet', async () => {
    const ring = notification(
      EventType.RTCNotification,
      { notification_type: 'ring', lifetime: 30_000 },
      { id: '$ring', at: NOW - 1_000 }
    )

    const rings = await callsWith([QUIET, ring]).fetchRings()

    expect(rings).toHaveLength(1)
    expect(rings[0]).toMatchObject({ eventId: '$ring' })
    expect(rings[0]).not.toHaveProperty('isQuiet')
  })
})
