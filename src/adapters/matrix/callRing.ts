import { EventType, type MatrixEvent, type Room } from 'matrix-js-sdk'
import { DEFAULT_EXPIRE_DURATION } from 'matrix-js-sdk/lib/matrixrtc'

import { RING_FALLBACK_GRACE_MS } from '@/domain/call'

import { isRoomCallMembership } from './callEncryption'
import { liveState } from './liveState'

const MAX_RING_MS = 120_000
const MAX_CLOCK_SKEW_MS = 20_000
export const RING_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCNotification,
  EventType.CallNotify
])
export function isQuietCall(event: MatrixEvent): boolean {
  if (!RING_EVENT_TYPES.has(event.getType())) return false
  const content = event.getContent<{
    notification_type?: unknown
    notify_type?: unknown
  }>()
  const type = content.notification_type ?? content.notify_type
  return type === 'notification' || type === 'notify'
}
export function readQuietCall(event: MatrixEvent): { until: number } | null {
  if (!isQuietCall(event)) return null
  const { sender_ts: senderTs } = event.getContent<{ sender_ts?: unknown }>()
  return { until: ringStart(senderTs, event.getTs()) + MAX_RING_MS }
}
const DECLINE_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCDecline,
  'm.rtc.decline'
])
export function readDeclinedRing(event: MatrixEvent): string | null {
  if (!DECLINE_EVENT_TYPES.has(event.getType())) return null
  const target = event.getContent()['m.relates_to'] as
    { event_id?: unknown } | undefined
  return typeof target?.event_id === 'string' ? target.event_id : null
}
function ringStart(senderTs: unknown, serverTs: number): number {
  if (typeof senderTs !== 'number') return serverTs
  return serverTs - senderTs > MAX_CLOCK_SKEW_MS
    ? serverTs
    : Math.min(senderTs, serverTs)
}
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

function membershipStart(event: MatrixEvent, createdTs: unknown): number {
  return typeof createdTs === 'number'
    ? Math.min(createdTs, event.getTs())
    : event.getTs()
}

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

// What a call line says changes on its own at these times, without an event
export function nextCallTurn(room: Room, now: number): number {
  const calls = room
    .getLiveTimeline()
    .getEvents()
    .filter(event => RING_EVENT_TYPES.has(event.getType()))
  if (calls.length === 0) return Infinity
  return Math.min(
    ...calls
      .map(event => readRing(event)?.until ?? 0)
      .filter(until => until > now),
    ...liveMemberEvents(room, now).map(({ endsAt }) => endsAt),
    Infinity
  )
}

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
