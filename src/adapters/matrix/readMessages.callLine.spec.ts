// The call event of the caller is one line of the conversation (Clément,
// 2026-11-13, D682; names in src/domain/callLine.spec.ts). A call of which a
// line exists is not shown a second time by the inferred « missed call » of
// D577. The event is written in the clear by anyone in the room, so a line
// counts only when it answers a ring of the same person. For a reader who is
// not the caller (D682): where D577 lists the ring, the line is « Missed »
// whatever answered_ts says and the ring stays hidden; where it does not, a
// line with answered_ts is answered and one without is hidden.
import {
  ConditionKind,
  EventType,
  MatrixEvent,
  PushRuleActionName,
  type Room
} from 'matrix-js-sdk'

import { readMessages, toMessage } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const BOB = '@bob:twake.app'
const CALL = 'app.twake.chat.call'

/** The content of a call event that answers the ring `ringId`. */
const about = (
  ringId: string,
  content: Record<string, unknown>
): Record<string, unknown> => ({
  ...content,
  'm.relates_to': { rel_type: 'm.reference', event_id: ringId }
})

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

const ring = (
  id: string,
  extra: Record<string, unknown> = {},
  sender = PIERRE
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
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

const decline = (ringId: string, sender = ME): MatrixEvent =>
  new MatrixEvent({
    event_id: `$decline${sender}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.RTCDecline,
    origin_server_ts: 2,
    content: { 'm.relates_to': { rel_type: 'm.reference', event_id: ringId } }
  })

const membership = (sender: string, at: number): MatrixEvent =>
  new MatrixEvent({
    event_id: `$member${sender}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.GroupCallMemberPrefix,
    state_key: `_${sender}_DEVICE`,
    origin_server_ts: at,
    content: {
      application: 'm.call',
      call_id: '',
      device_id: 'DEVICE',
      created_ts: at,
      expires: 60 * 60 * 1000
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

const idsOf = (room: Room): string[] =>
  readMessages(room, ME).map(({ id }) => id)

const MISSED_LINE = { intent: 'audio', started_ts: 1, ended_ts: 30_000 }

describe('readMessages, a call line', () => {
  it('shows an answered call of someone else on the left, with its duration, when the user was not rung for it', async () => {
    const room = await roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [BOB] } }),
      callEvent(
        '$c',
        PIERRE,
        about('$ring', {
          intent: 'video',
          started_ts: 1_000,
          answered_ts: 2_000,
          ended_ts: 62_000
        })
      )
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
      ring('$ring', {}, ME),
      callEvent('$c', ME, about('$ring', MISSED_LINE))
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
      ring('$ring'),
      callEvent('$c', PIERRE, about('$ring', MISSED_LINE))
    )
    expect(lines(room)).toMatchObject([
      { call: { direction: 'incoming', outcome: 'missed' } }
    ])
  })

  it('leaves out a call event that was deleted', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$c', PIERRE, about('$ring', MISSED_LINE), {
        unsigned: {
          redacted_because: {
            event_id: '$r',
            type: EventType.RoomRedaction,
            sender: PIERRE,
            origin_server_ts: 80_000,
            content: {}
          }
        }
      })
    )
    // its ring is missed as D577 says, there is no line
    expect(idsOf(room)).toEqual(['$ring'])
  })

  it('leaves out a call event that is not one: no intent, no end', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$a', PIERRE, about('$ring', { started_ts: 1, ended_ts: 2 })),
      callEvent(
        '$b',
        PIERRE,
        about('$ring', { intent: 'video', started_ts: 1 })
      ),
      callEvent('$c', PIERRE, about('$ring', {}))
    )
    expect(idsOf(room)).toEqual(['$ring'])
  })

  it('shows the call once: its line, not the inferred missed call of its ring', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent(
        '$c',
        PIERRE,
        about('$ring', {
          intent: 'video',
          started_ts: 1,
          ended_ts: 60_000
        })
      )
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

// Anyone in the room may send this event: it is read only as the line of the
// call it names, written by the one who rang
describe('readMessages, a call line nobody vouches for', () => {
  it('is ignored when the ring it names is not in the room, and hides nothing', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$c', PIERRE, about('$ghost', MISSED_LINE))
    )
    // the inferred missed call of the real ring is still there
    expect(idsOf(room)).toEqual(['$ring'])
  })

  it('is ignored when it names no ring at all', async () => {
    const room = await roomWith(callEvent('$c', PIERRE, MISSED_LINE))
    expect(idsOf(room)).toEqual([])
  })

  it('is ignored when the event it names is not a ring, and the message stays', async () => {
    const room = await roomWith(
      makeEvent('$msg', PIERRE, 'hello'),
      callEvent('$c', PIERRE, about('$msg', MISSED_LINE))
    )
    expect(idsOf(room)).toEqual(['$msg'])
  })

  it('is ignored when another person than the caller wrote it: it cannot hide a missed call', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$c', BOB, about('$ring', MISSED_LINE))
    )
    const shown = readMessages(room, ME)
    expect(shown.map(({ id }) => id)).toEqual(['$ring'])
    expect(shown[0]).toMatchObject({
      notice: 'missedCall',
      call: { outcome: 'missed' }
    })
  })

  it('is ignored when another person than the caller wrote it: it cannot fake an answer', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent(
        '$c',
        BOB,
        about('$ring', {
          intent: 'video',
          started_ts: 1,
          answered_ts: 2,
          ended_ts: 3_600_000
        })
      )
    )
    expect(lines(room)).toMatchObject([
      { id: '$ring', call: { outcome: 'missed' } }
    ])
    expect(idsOf(room)).toEqual(['$ring'])
  })

  it('is ignored when the user wrote it for a ring of someone else', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent('$c', ME, about('$ring', MISSED_LINE))
    )
    expect(idsOf(room)).toEqual(['$ring'])
  })
})

// A line with no answer is « missed » for the one who was rung, but only
// where D577 says that person missed that ring
describe('readMessages, a line nobody answered, for the one who was rung', () => {
  const unanswered = (...before: MatrixEvent[]): Promise<Room> =>
    roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [ME] } }),
      ...before,
      callEvent('$c', PIERRE, about('$ring', MISSED_LINE))
    )

  it('shows it missed when the ring was aimed at the user', async () => {
    expect(lines(await unanswered())).toMatchObject([
      { id: '$c', call: { outcome: 'missed' } }
    ])
  })

  it('shows nothing when the user declined the ring, and the ring stays hidden', async () => {
    expect(idsOf(await unanswered(decline('$ring')))).toEqual([])
  })

  it('shows it when someone else declined', async () => {
    expect(idsOf(await unanswered(decline('$ring', BOB)))).toEqual(['$c'])
  })

  it('shows nothing when the ring named another person', async () => {
    const room = await roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [BOB] } }),
      callEvent('$c', PIERRE, about('$ring', MISSED_LINE))
    )
    expect(idsOf(room)).toEqual([])
  })

  it('shows nothing in a room the user muted, as its push says nothing', async () => {
    const room = await unanswered()
    room.client.setPushRules({
      global: {
        override: [
          {
            rule_id: ROOM_ID,
            default: false,
            enabled: true,
            actions: [],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'room_id',
                pattern: ROOM_ID
              }
            ]
          }
        ],
        underride: [
          {
            rule_id: 'ring',
            default: false,
            enabled: true,
            actions: [PushRuleActionName.Notify],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'type',
                pattern: EventType.RTCNotification
              }
            ]
          }
        ]
      }
    })
    expect(idsOf(room)).toEqual([])
  })

  it('shows nothing when the user is in the call', async () => {
    const room = await unanswered()
    await room.addLiveEvents([membership(ME, 500)], { addToState: true })
    expect(idsOf(room)).toEqual([])
  })

  it('still shows an answered call when the user declined its ring', async () => {
    const room = await roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [ME] } }),
      decline('$ring'),
      callEvent(
        '$c',
        PIERRE,
        about('$ring', {
          intent: 'audio',
          started_ts: 1,
          answered_ts: 5,
          ended_ts: 9_000
        })
      )
    )
    expect(lines(room)).toMatchObject([
      { id: '$c', call: { outcome: 'answered', durationMs: 8_995 } }
    ])
  })
  it('shows it answered, with its duration, when the user was in the call', async () => {
    const room = await roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [ME] } }),
      callEvent(
        '$c',
        PIERRE,
        about('$ring', {
          intent: 'audio',
          started_ts: 1,
          answered_ts: 5,
          ended_ts: 9_000
        })
      )
    )
    await room.addLiveEvents([membership(ME, 500)], { addToState: true })
    expect(lines(room)).toMatchObject([
      { id: '$c', call: { outcome: 'answered', durationMs: 8_995 } }
    ])
  })

  it('shows a call taken by someone else as missed, with no duration, and hides the ring', async () => {
    const room = await roomWith(
      ring('$ring'),
      callEvent(
        '$c',
        PIERRE,
        about('$ring', {
          intent: 'video',
          started_ts: 1,
          answered_ts: 5,
          ended_ts: 9_000
        })
      )
    )
    expect(idsOf(room)).toEqual(['$c'])
    expect(lines(room)).toEqual([
      {
        id: '$c',
        isOwn: false,
        sentAt: 70_000,
        call: { direction: 'incoming', isVideo: true, outcome: 'missed' }
      }
    ])
  })

  it('shows nothing for a line with no answer when the ring named another person', async () => {
    const room = await roomWith(
      ring('$ring', { 'm.mentions': { user_ids: [BOB] } }),
      callEvent('$c', PIERRE, about('$ring', MISSED_LINE))
    )
    expect(idsOf(room)).toEqual([])
  })

  it.each([
    ['whose ring is not in the room', () => [] as MatrixEvent[]],
    ['whose ring is of another sender', () => [ring('$ring', {}, BOB)]]
  ])(
    'never gives a call to a message read alone for a call event %s',
    async (_name, rings) => {
      const forged = callEvent(
        '$forged',
        PIERRE,
        about('$ring', { ...MISSED_LINE, answered_ts: 5 })
      )
      const room = await roomWith(...rings(), forged)
      expect(toMessage(forged, room, ME, null).call).toBeUndefined()
    }
  )

  it('shows the line of a trusted ring with no text', async () => {
    const trusted = callEvent(
      '$c',
      PIERRE,
      about('$ring', { ...MISSED_LINE, answered_ts: 5 })
    )
    const room = await roomWith(ring('$ring'), trusted)
    const message = readMessages(room, ME).find(({ id }) => id === '$c')
    expect(message?.call).toBeTruthy()
    expect(message?.text).toBe('')
  })
})
