import { EventType, type Room } from 'matrix-js-sdk'

import { RTC_NOTIFICATION_UNSTABLE } from '@/domain/extensions'

import { MESSAGE_TYPES } from './readMessages'

/** What lists a room again, beside its messages: a ring (D577), a sticker. */
const LISTING_TYPES = new Set([
  ...MESSAGE_TYPES,
  EventType.Sticker,
  'm.call.invite',
  RTC_NOTIFICATION_UNSTABLE,
  'm.rtc.notification'
])

/**
 * The timeline loaded starts at the creation of the room and holds nothing
 * that lists it: no older message waits on the server (D774).
 */
export function isKnownEmpty(room: Room): boolean {
  const events = room.getLiveTimeline().getEvents()
  return (
    events.some(event => event.getType() === 'm.room.create') &&
    !events.some(event => LISTING_TYPES.has(event.getType()))
  )
}
