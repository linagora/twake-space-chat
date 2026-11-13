// A call that has its line (D680) is read in the conversation as a bubble
// that tells nothing: it is no unread message and no mention, and a receipt
// never goes to the ring it covers. A line nobody vouches for covers nothing.
import { EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readMainState } from './readMainState'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'

const ring = (id: string, sender = ALICE): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.RTCNotification,
    origin_server_ts: 5,
    content: {
      notification_type: 'ring',
      sender_ts: 5,
      lifetime: 90_000,
      'm.mentions': { room: true }
    }
  })

const line = (id: string, sender: string, ringId: string): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: 'app.twake.chat.call',
    origin_server_ts: 70_000,
    content: {
      intent: 'audio',
      started_ts: 5,
      ended_ts: 30_000,
      'm.relates_to': { rel_type: 'm.reference', event_id: ringId }
    }
  })

async function roomWith(...events: MatrixEvent[]): Promise<Room> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: false })
  return room
}

describe('readMainState and the line of a call (D680)', () => {
  it('counts a ring nobody wrote a line for as one unread mention (D577)', async () => {
    const room = await roomWith(ring('$ring'))
    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      mentionCount: 1,
      latestEventId: '$ring'
    })
  })

  it('counts neither the line of a call nor the ring it covers', async () => {
    const room = await roomWith(ring('$ring'), line('$c', ALICE, '$ring'))
    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 0,
      mentionCount: 0
    })
  })

  it('never aims the receipt at a ring its line covers', async () => {
    const room = await roomWith(
      makeEvent('$1', ALICE, 'hello'),
      ring('$ring'),
      line('$c', ALICE, '$ring')
    )
    const state = readMainState(room, ME)
    expect(state.unreadCount).toBe(1)
    expect(state.latestEventId).not.toBe('$ring')
  })

  it('leaves the room read once the receipt goes where it points, a line being the last event', async () => {
    const room = await roomWith(
      makeEvent('$1', ALICE, 'hello'),
      ring('$ring'),
      line('$c', ALICE, '$ring')
    )
    const { latestEventId } = readMainState(room, ME)
    expect(latestEventId).not.toBeNull()
    expect(readMainState(room, ME, latestEventId)).toMatchObject({
      unreadCount: 0,
      mentionCount: 0
    })
  })

  it('keeps the ring unread when the line was written by another person', async () => {
    const room = await roomWith(ring('$ring'), line('$c', BOB, '$ring'))
    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      mentionCount: 1
    })
  })

  it('keeps the ring unread when the line names another event', async () => {
    const room = await roomWith(ring('$ring'), line('$c', ALICE, '$ghost'))
    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      mentionCount: 1
    })
  })

  it('counts the message as before when a line names it instead of a ring', async () => {
    const room = await roomWith(
      makeEvent('$msg', ALICE, 'hello'),
      line('$c', ALICE, '$msg')
    )
    expect(readMainState(room, ME).unreadCount).toBe(1)
  })
})
