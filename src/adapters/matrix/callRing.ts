import { EventType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { isRoomCallMembership } from './callEncryption'
import { liveState } from './liveState'

/** A ring lasts at most this long, whatever the sender says (MSC4075); same cap in public/push-display.js. */
const MAX_RING_MS = 120_000
/** The ring of a call (MSC4075), and its earlier name. */
export const RING_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCNotification,
  EventType.CallNotify
])
/** The decline of a ring (MSC4075): sent as the SDK names it, read under both. */
const DECLINE_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCDecline,
  'm.rtc.decline'
])
/** The ring a decline answers, null for any other event. */
export function readDeclinedRing(event: MatrixEvent): string | null {
  if (!DECLINE_EVENT_TYPES.has(event.getType())) return null
  const target = event.getContent()['m.relates_to'] as
    { event_id?: unknown } | undefined
  return typeof target?.event_id === 'string' ? target.event_id : null
}
/** The ring of a call (MSC4075), as the one who starts the call sends it. */
export function readRing(event: MatrixEvent): { until: number } | null {
  if (!RING_EVENT_TYPES.has(event.getType())) return null
  const content = event.getContent<{
    sender_ts?: unknown
    lifetime?: unknown
    notification_type?: unknown
    notify_type?: unknown
  }>()
  if ((content.notification_type ?? content.notify_type) !== 'ring') {
    return null
  }
  // Written by the caller: a date to come would ring for ever
  const sentAt =
    typeof content.sender_ts === 'number'
      ? Math.min(content.sender_ts, event.getTs())
      : event.getTs()
  const lifetime =
    typeof content.lifetime === 'number' ? content.lifetime : MAX_RING_MS
  return { until: sentAt + Math.min(lifetime, MAX_RING_MS) }
}

/** The membership events of the devices in the call now, with their content. */
export function liveMemberEvents(
  room: Room,
  now: number
): {
  userId: string
  deviceId: string
  stateKey: string
  createdAt: number
  content: Record<string, unknown>
}[] {
  const state = liveState(room)
  const events = state?.getStateEvents(EventType.GroupCallMemberPrefix) ?? []
  return events.flatMap(event => {
    const content = event.getContent<{
      application?: unknown
      call_id?: unknown
      device_id?: unknown
      expires?: unknown
      created_ts?: unknown
    }>()
    const userId = event.getSender()
    if (typeof content.device_id !== 'string' || !userId) return []
    // The call of the room only: not another RTC application or call
    if (!isRoomCallMembership(content)) return []
    const createdAt =
      typeof content.created_ts === 'number'
        ? content.created_ts
        : event.getTs()
    const expires = typeof content.expires === 'number' ? content.expires : 0
    if (expires > 0 && createdAt + expires <= now) return []
    return [
      {
        userId,
        deviceId: content.device_id,
        stateKey: event.getStateKey() ?? '',
        createdAt,
        content: event.getContent<Record<string, unknown>>()
      }
    ]
  })
}

/** When the first membership of these rooms to expire does, or null. */
export function nextMemberExpiry(rooms: Room[], now: number): number | null {
  const times = rooms.flatMap(room =>
    liveMemberEvents(room, now).flatMap(({ createdAt, content }) =>
      typeof content.expires === 'number' && content.expires > 0
        ? [createdAt + content.expires]
        : []
    )
  )
  return times.length > 0 ? Math.min(...times) : null
}
