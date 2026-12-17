import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { toCallLine, type CallLine } from '@/domain/callLine'
import { CALL_LINE_TYPE } from '@/domain/extensions'

import { readCallRing, withCallCards } from './callCard'
import { RING_EVENT_TYPES, isQuietCall, readRing } from './callRing'
import { readMissedCalls, type MissedCall } from './missedCalls'
import { readQuietCards } from './quietCalls'

export function readCallEvent(event: MatrixEvent): CallLine | null {
  if (event.getType() !== CALL_LINE_TYPE || event.isRedacted()) return null
  return toCallLine(event.getContent(), false)
}

export interface CallCover {
  lines: ReadonlyMap<MatrixEvent, CallLine>
  missed: ReadonlyMap<MatrixEvent, MissedCall>
  cards: ReadonlyMap<MatrixEvent, CallLine>
}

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

export function readCallCover(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[]
): CallCover {
  return withCallCards(
    room,
    userId,
    events,
    readLineCover(room, userId, events)
  )
}

function readLineCover(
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
    const ringId = coverLine(room, userId, event, inferred, lines, missed)
    if (ringId) covered.add(ringId)
  }
  for (const call of inferred.values()) {
    if (!covered.has(call.event.getId() ?? '')) missed.set(call.event, call)
  }
  for (const [event, card] of readQuietCards(room, userId, events)) {
    lines.set(event, card)
  }
  return { lines, missed, cards: new Map() }
}

function coverLine(
  room: Room,
  userId: string,
  event: MatrixEvent,
  inferred: ReadonlyMap<string | undefined, MissedCall>,
  lines: Map<MatrixEvent, CallLine>,
  missed: Map<MatrixEvent, MissedCall>
): string | null {
  const ringId = readTrustedRing(room, event)
  const line = readCallEvent(event)
  if (!ringId || !line) return null
  const call = inferred.get(ringId)
  const own = event.getSender() === userId
  const shown = readLineFor(event, line, own, call)
  if (shown) lines.set(event, shown)
  if (call && !own) missed.set(event, call)
  return ringId
}

export function readCall(event: MatrixEvent): CallLine | null {
  if (event.isRedacted()) return null
  if (!RING_EVENT_TYPES.has(event.getType()) || isQuietCall(event)) return null
  return {
    direction: 'incoming',
    isVideo: event.getContent()['m.call.intent'] === 'video',
    outcome: 'missed'
  }
}
