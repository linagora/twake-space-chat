import { EventType, type MatrixEvent, type Room } from 'matrix-js-sdk'
import { DEFAULT_EXPIRE_DURATION } from 'matrix-js-sdk/lib/matrixrtc'

import { RING_FALLBACK_GRACE_MS } from '@/domain/call'

import { isRoomCallMembership } from './callEncryption'
import { liveState } from './liveState'

/** A ring lasts at most this long, whatever the sender says (MSC4075); same cap in public/push-display.js. */
const MAX_RING_MS = 120_000
/** A sender date this far behind the server is a slow clock, not a delay. */
const MAX_CLOCK_SKEW_MS = 20_000
/** The ring of a call (MSC4075), and its earlier name. */
export const RING_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCNotification,
  EventType.CallNotify
])
/** A call started without ringing (MSC4075 `notification`, legacy `notify`). */
export function isQuietCall(event: MatrixEvent): boolean {
  if (!RING_EVENT_TYPES.has(event.getType())) return false
  const content = event.getContent<{
    notification_type?: unknown
    notify_type?: unknown
  }>()
  const type = content.notification_type ?? content.notify_type
  return type === 'notification' || type === 'notify'
}
/** When a quiet call ends being news: as long as a ring could last. */
export function readQuietCall(event: MatrixEvent): { until: number } | null {
  if (!isQuietCall(event)) return null
  const { sender_ts: senderTs } = event.getContent<{ sender_ts?: unknown }>()
  return { until: ringStart(senderTs, event.getTs()) + MAX_RING_MS }
}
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
/**
 * When a ring starts: the date its sender wrote, unless it is ahead of the
 * server (it would ring for ever) or more than 20 s behind it (a slow clock of
 * the caller: MSC4075 falls back to the server on larger deviations).
 */
function ringStart(senderTs: unknown, serverTs: number): number {
  if (typeof senderTs !== 'number') return serverTs
  return serverTs - senderTs > MAX_CLOCK_SKEW_MS
    ? serverTs
    : Math.min(senderTs, serverTs)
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
  const sentAt = ringStart(content.sender_ts, event.getTs())
  const lifetime =
    typeof content.lifetime === 'number' ? content.lifetime : MAX_RING_MS
  return { until: sentAt + Math.min(lifetime, MAX_RING_MS) }
}

/**
 * When a membership started: its own `created_ts`, never later than when the
 * server received it (a date ahead would keep it in the call).
 */
function membershipStart(event: MatrixEvent, createdTs: unknown): number {
  return typeof createdTs === 'number'
    ? Math.min(createdTs, event.getTs())
    : event.getTs()
}

/**
 * When a membership ends: `expires` after its start, 4 h without it, as
 * matrix-js-sdk does (MSC4143); never more than 4 h after its newest state
 * event, which a device sends again before then.
 */
function membershipEnd(
  event: MatrixEvent,
  createdAt: number,
  expires: unknown
): number {
  return Math.min(
    createdAt +
      (typeof expires === 'number' ? expires : DEFAULT_EXPIRE_DURATION),
    event.getTs() + DEFAULT_EXPIRE_DURATION
  )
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
  endsAt: number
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
    const createdAt = membershipStart(event, content.created_ts)
    const endsAt = membershipEnd(event, createdAt, content.expires)
    if (endsAt <= now) return []
    return [
      {
        userId,
        deviceId: content.device_id,
        stateKey: event.getStateKey() ?? '',
        createdAt,
        endsAt,
        content: event.getContent<Record<string, unknown>>()
      }
    ]
  })
}

/**
 * When the first membership of these rooms expires, or the grace of the ring
 * fallback of one of another user ends (RING_FALLBACK_GRACE_MS), or null.
 */
export function nextMemberExpiry(
  rooms: Room[],
  now: number,
  ownUserId: string
): number | null {
  const times = rooms.flatMap(room =>
    liveMemberEvents(room, now).flatMap(({ userId, createdAt, endsAt }) => {
      const graceEnd = createdAt + RING_FALLBACK_GRACE_MS
      return userId !== ownUserId && graceEnd > now
        ? [endsAt, graceEnd]
        : [endsAt]
    })
  )
  return times.length > 0 ? Math.min(...times) : null
}
