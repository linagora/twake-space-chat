// A call started without ringing (Clément, 2026-12-10): MSC4075
// `notification_type: "notification"`. The conversation shows it as a call
// card, so the others join when they want: who started it (incoming for the
// others, outgoing for the caller, the video or audio intent), `ongoing`
// while someone is in the call, `ended` after (new outcome, « Call ended »).
// Never « Missed call »: nobody was rung. In a channel the call thread root
// (D105) already is the card of the call (D806): no second card for the
// notification.
//
// Shape assumed: `Message.call` of the notification event, `CallLine.outcome`
// gains 'ended', and `CallLine.isQuiet: true` marks the card of a call started
// without ringing (the card then names who started it).
import { EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readMessages } from './readMessages'
import { makeRoom, ME, ROOM_ID } from './testing'

const BOB = '@bob:twake.app'
const HOUR = 60 * 60 * 1000

const quietCall = (
  id: string,
  sender: string,
  at: number,
  type: string = EventType.RTCNotification
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type,
    origin_server_ts: at,
    content:
      type === EventType.RTCNotification
        ? {
            notification_type: 'notification',
            sender_ts: at,
            'm.mentions': { room: true },
            'm.call.intent': 'video'
          }
        : { notify_type: 'notify', 'm.mentions': { room: true } }
  })

const member = (sender: string, at: number, isIn: boolean): MatrixEvent =>
  new MatrixEvent({
    event_id: `$member${sender}${String(at)}${String(isIn)}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.GroupCallMemberPrefix,
    state_key: `_${sender}_DEVICE`,
    origin_server_ts: at,
    content: isIn
      ? {
          application: 'm.call',
          call_id: '',
          device_id: 'DEVICE',
          created_ts: at,
          expires: HOUR
        }
      : {}
  })

const callRoot = (id: string, sender: string, at: number): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: at,
    content: {
      msgtype: 'm.text',
      body: 'Meeting started',
      'm.mentions': {},
      'app.twake.chat.call_thread': {}
    }
  })

async function roomWith(...events: MatrixEvent[]): Promise<Room> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: true })
  return room
}

const cards = (room: Room): { id: string; call: unknown }[] =>
  readMessages(room, ME)
    .filter(message => message.call)
    .map(({ id, call }) => ({ id, call }))

describe('a call started without ringing, in the conversation', () => {
  const start = Date.now() - 10 * 60_000

  it('is a card of an incoming call, going on, for the others', async () => {
    const room = await roomWith(
      member(BOB, start, true),
      quietCall('$quiet', BOB, start + 500)
    )

    expect(cards(room)).toEqual([
      {
        id: '$quiet',
        call: {
          direction: 'incoming',
          isVideo: true,
          outcome: 'ongoing',
          isQuiet: true
        }
      }
    ])
  })

  it('is a card of an outgoing call for its caller', async () => {
    const room = await roomWith(
      member(ME, start, true),
      quietCall('$quiet', ME, start + 500)
    )

    expect(cards(room)).toEqual([
      expect.objectContaining({
        id: '$quiet',
        call: expect.objectContaining({
          direction: 'outgoing',
          outcome: 'ongoing'
        })
      })
    ])
  })

  it('says the call ended once nobody is in it', async () => {
    const room = await roomWith(
      member(BOB, start, true),
      quietCall('$quiet', BOB, start + 500),
      member(BOB, start + 5 * 60_000, false)
    )

    expect(cards(room)).toEqual([
      expect.objectContaining({
        id: '$quiet',
        call: expect.objectContaining({ outcome: 'ended' })
      })
    ])
  })

  it('goes on only for the latest call: an older card is ended', async () => {
    const room = await roomWith(
      member(BOB, start, true),
      quietCall('$first', BOB, start + 500),
      member(BOB, start + 60_000, false),
      member(BOB, start + 120_000, true),
      quietCall('$second', BOB, start + 120_500)
    )

    expect(
      cards(room).map(card => [
        card.id,
        (card.call as { outcome: string }).outcome
      ])
    ).toEqual([
      ['$first', 'ended'],
      ['$second', 'ongoing']
    ])
  })

  it('is also read under the legacy name of the notification', async () => {
    const room = await roomWith(
      member(BOB, start, true),
      quietCall('$legacy', BOB, start + 500, EventType.CallNotify)
    )

    expect(cards(room).map(card => card.id)).toEqual(['$legacy'])
  })

  it('is never listed as a missed call', async () => {
    const room = await roomWith(
      quietCall('$quiet', BOB, start + 500),
      member(BOB, start + 5 * 60_000, false)
    )

    const messages = readMessages(room, ME)

    expect(messages.some(message => message.notice === 'missedCall')).toBe(
      false
    )
    expect(messages.some(message => message.call?.outcome === 'missed')).toBe(
      false
    )
  })

  it('in a channel with its call thread root: the root alone is the card', async () => {
    const room = await roomWith(
      callRoot('$root', BOB, start),
      member(BOB, start + 500, true),
      quietCall('$quiet', BOB, start + 1_000)
    )

    expect(cards(room).map(card => card.id)).toEqual(['$root'])
  })
})
