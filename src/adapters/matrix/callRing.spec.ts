import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { readRing } from './callRing'
import { ROOM_ID } from './testing'

const ORIGIN = Date.UTC(2026, 10, 25, 9, 30, 59, 110)
const SLOW_SENDER = Date.UTC(2026, 10, 25, 9, 29, 46, 427)

const ringAt = (senderTs: number, lifetime = 60_000): MatrixEvent =>
  new MatrixEvent({
    event_id: '$ring',
    room_id: ROOM_ID,
    sender: '@taisiya:twake.app',
    type: EventType.RTCNotification,
    origin_server_ts: ORIGIN,
    content: {
      notification_type: 'ring',
      sender_ts: senderTs,
      lifetime,
      'm.mentions': { room: true }
    }
  })

describe('how long a ring rings', () => {
  it('rings a minute from its arrival at the server when the caller clock is 72 s slow (the real case)', () => {
    expect(readRing(ringAt(SLOW_SENDER))).toEqual({ until: ORIGIN + 60_000 })
  })

  it('counts from the server once the sender date is more than 20 s behind it', () => {
    expect(readRing(ringAt(ORIGIN - 20_001))).toEqual({
      until: ORIGIN + 60_000
    })
  })

  it('still counts from the sender date when it is 20 s behind the server or less', () => {
    expect(readRing(ringAt(ORIGIN - 20_000))).toEqual({
      until: ORIGIN - 20_000 + 60_000
    })
    expect(readRing(ringAt(ORIGIN - 3_000))).toEqual({
      until: ORIGIN - 3_000 + 60_000
    })
  })

  it('counts from the server when the sender date is ahead of it: a ring never lasts for ever', () => {
    expect(readRing(ringAt(ORIGIN + 3_600_000))).toEqual({
      until: ORIGIN + 60_000
    })
  })

  it('keeps the cap of 120 s when the sender clock is slow', () => {
    expect(readRing(ringAt(SLOW_SENDER, 600_000))).toEqual({
      until: ORIGIN + 120_000
    })
  })
})
