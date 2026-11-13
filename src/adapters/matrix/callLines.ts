import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { toCallLine, type CallLine } from '@/domain/callLine'
import { CALL_LINE_TYPE } from '@/domain/extensions'

import { RING_EVENT_TYPES, readRing } from './callRing'
import { readMissedCalls } from './missedCalls'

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
  /** The call events drawn as a line. */
  lines: ReadonlySet<MatrixEvent>
  /** The rings missed as D577 infers, minus those a trusted line covers. */
  missed: ReadonlySet<MatrixEvent>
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

/**
 * Anyone in the room may send a call event, so it counts only as the line of
 * a ring of the same sender that is in the room. A trusted line covers its
 * ring (no second « missed »); drawn for a reader who was rung only where D577
 * lists that ring, else neither is shown.
 */
export function readCallCover(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[]
): CallCover {
  const inferred = readMissedCalls(room, userId)
  const inferredIds = new Set(inferred.map(missed => missed.event.getId()))
  const lines = new Set<MatrixEvent>()
  const covered = new Set<string>()
  for (const event of events) {
    const ringId = readTrustedRing(room, event)
    if (!ringId) continue
    covered.add(ringId)
    const isHidden =
      event.getSender() !== userId &&
      event.getContent().answered_ts === undefined &&
      !inferredIds.has(ringId)
    if (!isHidden) lines.add(event)
  }
  return {
    lines,
    missed: new Set(
      inferred.map(m => m.event).filter(e => !covered.has(e.getId() ?? ''))
    )
  }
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
