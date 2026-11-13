import { type MatrixEvent } from 'matrix-js-sdk'

import { toCallLine, type CallLine } from '@/domain/callLine'
import { CALL_LINE_TYPE } from '@/domain/extensions'

import { RING_EVENT_TYPES } from './callRing'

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

/** The rings of the calls that have their own line: not missed a second time. */
export function ringsWithLine(events: readonly MatrixEvent[]): Set<string> {
  const ids = new Set<string>()
  for (const event of events) {
    const ring = readCallEvent(event) ? readCallRing(event) : null
    if (ring) ids.add(ring)
  }
  return ids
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
