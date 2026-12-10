import { createClient, EventType, MatrixEvent, Room } from 'matrix-js-sdk'

import { readRing } from './callRing'
import { readMissedCalls } from './missedCalls'

/*
 * Need of 2026-12-10 (Clément): a call started without ringing is MSC4075
 * `notification_type: "notification"` (`notify_type: "notify"` in the legacy
 * `call.notify`). It never rings and is never a missed call: nobody was
 * asked to answer.
 */
const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const ROOM_ID = '!room:twake.app'
const AT = 1_000_000

const quiet = (type: string, content: Record<string, unknown>): MatrixEvent =>
  new MatrixEvent({
    event_id: '$quiet',
    room_id: ROOM_ID,
    sender: ALICE,
    type,
    origin_server_ts: AT,
    content: { sender_ts: AT, lifetime: 90_000, ...content }
  })

const NOTIFICATION = quiet(EventType.RTCNotification, {
  notification_type: 'notification'
})
const LEGACY = quiet(EventType.CallNotify, { notify_type: 'notify' })

describe('a call started without ringing', () => {
  it('never rings', () => {
    expect(readRing(NOTIFICATION)).toBeNull()
    expect(readRing(LEGACY)).toBeNull()
  })

  it('is never a missed call, long after it', async () => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    for (const event of [NOTIFICATION, LEGACY]) {
      const room = new Room(ROOM_ID, client, ME)
      await room.addLiveEvents([event], { addToState: true })

      expect(readMissedCalls(room, ME, AT + 10 * 60_000)).toEqual([])
    }
  })
})
