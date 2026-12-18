import { EventType, type Room } from 'matrix-js-sdk'

import { RTC_NOTIFICATION_UNSTABLE } from '@/domain/extensions'

import { MESSAGE_TYPES } from './readMessages'

const LISTING_TYPES = new Set([
  ...MESSAGE_TYPES,
  EventType.Sticker,
  'm.call.invite',
  RTC_NOTIFICATION_UNSTABLE,
  'm.rtc.notification'
])

export function isKnownEmpty(room: Room): boolean {
  const events = room.getLiveTimeline().getEvents()
  return (
    events.some(event => event.getType() === 'm.room.create') &&
    !events.some(event => LISTING_TYPES.has(event.getType()))
  )
}
