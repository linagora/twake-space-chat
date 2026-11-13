// The call event of the caller is one line of the conversation (Clément,
// 2026-11-13; names in src/domain/callLine.spec.ts). A call of which a line
// exists is not shown a second time by the inferred « missed call » of D577.
import { EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readMessages } from './readMessages'
import { makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const CALL = 'app.twake.chat.call'

const callEvent = (
  id: string,
  sender: string,
  content: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: CALL,
    origin_server_ts: 70_000,
    content,
    ...extra
  })

const ring = (id: string, extra: Record<string, unknown> = {}): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender: PIERRE,
    type: EventType.RTCNotification,
    origin_server_ts: 1,
    content: {
      notification_type: 'ring',
      sender_ts: 1,
      lifetime: 90_000,
      'm.mentions': { room: true },
      ...extra
    }
  })

async function roomWith(...events: MatrixEvent[]): Promise<Room> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: false })
  return room
}

const lines = (room: Room): unknown[] =>
  readMessages(room, ME).flatMap(({ id, call, isOwn, sentAt }) =>
    call ? [{ id, call, isOwn, sentAt }] : []
  )

describe('readMessages, a call line', () => {
  it('shows an answered call of someone else on the left, with its duration', async () => {
    const room = await roomWith(
      callEvent('$c', PIERRE, {
        intent: 'video',
        started_ts: 1_000,
        answered_ts: 2_000,
        ended_ts: 62_000
      })
    )
    expect(lines(room)).toEqual([
      {
        id: '$c',
        isOwn: false,
        sentAt: 70_000,
        call: {
          direction: 'incoming',
          isVideo: true,
          outcome: 'answered',
          durationMs: 60_000
        }
      }
    ])
  })

  it('shows the call the user rang and nobody answered as canceled, on the right', async () => {
    const room = await roomWith(
      callEvent('$c', ME, { intent: 'audio', started_ts: 1, ended_ts: 30_000 })
    )
    expect(lines(room)).toMatchObject([
      {
        id: '$c',
        isOwn: true,
        call: { direction: 'outgoing', isVideo: false, outcome: 'canceled' }
      }
    ])
  })

  it('shows the same event as missed to the one who was rung', async () => {
    const room = await roomWith(
      callEvent('$c', PIERRE, { intent: 'audio', started_ts: 1, ended_ts: 30 })
    )
    expect(lines(room)).toMatchObject([
      { call: { direction: 'incoming', outcome: 'missed' } }
    ])
  })

  it('leaves out a call event that was deleted', async () => {
    const room = await roomWith(
      callEvent(
        '$c',
        PIERRE,
        { intent: 'audio', started_ts: 1, ended_ts: 30 },
        {
          unsigned: {
            redacted_because: {
              event_id: '$r',
              type: EventType.RoomRedaction,
              sender: PIERRE,
              origin_server_ts: 80_000,
              content: {}
            }
          }
        }
      )
    )
    expect(lines(room)).toEqual([])
  })

  it('leaves out a call event that is not one: no intent, no end', async () => {
    const room = await roomWith(
      callEvent('$a', PIERRE, { started_ts: 1, ended_ts: 2 }),
      callEvent('$b', PIERRE, { intent: 'video', started_ts: 1 }),
      callEvent('$c', PIERRE, {})
    )
    expect(lines(room)).toEqual([])
  })

  it('shows the call once: its line, not the inferred missed call of its ring', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$c', PIERRE, {
        intent: 'video',
        started_ts: 1,
        ended_ts: 60_000,
        'm.relates_to': { rel_type: 'm.reference', event_id: '$ring' }
      })
    )
    const shown = readMessages(room, ME)
    expect(shown.map(({ id }) => id)).toEqual(['$c'])
    expect(shown.some(({ notice }) => notice === 'missedCall')).toBe(false)
    expect(shown[0]?.call).toMatchObject({ outcome: 'missed', isVideo: true })
  })

  it('keeps the inferred missed call of a ring with no line, and gives it its intent', async () => {
    const room = await roomWith(
      ring('$video', { 'm.call.intent': 'video' }),
      new MatrixEvent({
        ...ring('$voice').event,
        event_id: '$voice',
        origin_server_ts: 200_000,
        content: {
          notification_type: 'ring',
          sender_ts: 200_000,
          lifetime: 90_000,
          'm.mentions': { room: true },
          'm.call.intent': 'audio'
        }
      })
    )
    const shown = readMessages(room, ME)
    expect(shown.map(({ id, notice }) => ({ id, notice }))).toEqual([
      { id: '$video', notice: 'missedCall' },
      { id: '$voice', notice: 'missedCall' }
    ])
    expect(shown.map(({ call }) => call)).toEqual([
      { direction: 'incoming', isVideo: true, outcome: 'missed' },
      { direction: 'incoming', isVideo: false, outcome: 'missed' }
    ])
  })
})
