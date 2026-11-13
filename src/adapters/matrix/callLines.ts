import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { toCallLine, type CallLine } from '@/domain/callLine'
import { CALL_LINE_TYPE } from '@/domain/extensions'

import { RING_EVENT_TYPES, readRing } from './callRing'
import { readMissedCalls, type MissedCall } from './missedCalls'

/** A call event of the caller (not deleted, with an intent and an end). */
export function readCallEvent(event: MatrixEvent): CallLine | null {
  if (event.getType() !== CALL_LINE_TYPE || event.isRedacted()) return null
  return toCallLine(event.getContent(), false)
}

/** The ring a call event refers to (`m.reference`), null without. */
function readCallRing(event: MatrixEvent): string | null {
  const target: unknown = event.getContent()['m.relates_to']
  const id = (target as { event_id?: unknown } | undefined)?.event_id
  return typeof id === 'string' ? id : null
}

/** What the call events of a timeline change for the reader (D680). */
export interface CallCover {
  /** The call events drawn as a line, as this reader reads each. */
  lines: ReadonlyMap<MatrixEvent, CallLine>
  /**
   * The missed calls (D577) by the event that carries them: a trusted line
   * (which hides its ring), else the ring itself. They count as unread and as
   * a mention, and the Activity lists them.
   */
  missed: ReadonlyMap<MatrixEvent, MissedCall>
}

/** The ring a call event answers, when it is that of the same sender, in the room. */
function readTrustedRing(room: Room, event: MatrixEvent): string | null {
  const ringId = readCallEvent(event) ? readCallRing(event) : null
  const ring = ringId ? room.findEventById(ringId) : undefined
  return ringId &&
    ring &&
    readRing(ring) &&
    ring.getSender() === event.getSender()
    ? ringId
    : null
}

/** The line as this reader sees it (D680); null: hidden. */
function readLineFor(
  event: MatrixEvent,
  line: CallLine,
  isOwn: boolean,
  call: MissedCall | undefined
): CallLine | null {
  if (isOwn) return toCallLine(event.getContent(), true)
  if (call)
    return { direction: 'incoming', isVideo: line.isVideo, outcome: 'missed' }
  return event.getContent().answered_ts === undefined ? null : line
}

/**
 * Anyone in the room may send a call event, so it counts only as the line of
 * a ring of the same sender that is in the room. For its caller it is the
 * call. For a reader who was rung where D577 lists the ring, it is « Missed »
 * whatever answered_ts says, carries the ring (hidden) and its unread; where
 * D577 does not list it, an answered line is drawn answered and any other is
 * hidden.
 */
export function readCallCover(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[]
): CallCover {
  const inferred = new Map(
    readMissedCalls(room, userId).map(call => [call.event.getId(), call])
  )
  const lines = new Map<MatrixEvent, CallLine>()
  const missed = new Map<MatrixEvent, MissedCall>()
  const covered = new Set<string>()
  for (const event of events) {
    const ringId = readTrustedRing(room, event)
    const line = readCallEvent(event)
    if (!ringId || !line) continue
    covered.add(ringId)
    const call = inferred.get(ringId)
    const own = event.getSender() === userId
    const shown = readLineFor(event, line, own, call)
    if (shown) lines.set(event, shown)
    if (call && !own) missed.set(event, call)
  }
  for (const call of inferred.values()) {
    if (!covered.has(call.event.getId() ?? '')) missed.set(call.event, call)
  }
  return { lines, missed }
}

/** The line of an event for the user: a call event, or a ring missed (D577). */
export function readCall(event: MatrixEvent, userId: string): CallLine | null {
  if (event.isRedacted()) return null
  if (event.getType() === CALL_LINE_TYPE) {
    return toCallLine(event.getContent(), event.getSender() === userId)
  }
  if (!RING_EVENT_TYPES.has(event.getType())) return null
  return {
    direction: 'incoming',
    isVideo: event.getContent()['m.call.intent'] === 'video',
    outcome: 'missed'
  }
}
