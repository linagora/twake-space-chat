import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type CallLine } from '@/domain/callLine'
import { CALL_LINE_TYPE } from '@/domain/extensions'

import type { CallCover } from './callLines'
import { liveMemberEvents, RING_EVENT_TYPES } from './callRing'
import { isCallThreadRoot } from './callThread'
import type { MissedCall } from './missedCalls'

/** A ring belongs to a call thread root when sent this close to it, by its sender. */
const ROOT_RING_WINDOW_MS = 30_000

/** The ring a call event refers to (`m.reference`), null without. */
export function readCallRing(event: MatrixEvent): string | null {
  const target: unknown = event.getContent()['m.relates_to']
  const id = (target as { event_id?: unknown } | undefined)?.event_id
  return typeof id === 'string' ? id : null
}

/** The ring a carrier of a call is, or answers. */
const ringOf = (event: MatrixEvent): string | null =>
  RING_EVENT_TYPES.has(event.getType())
    ? (event.getId() ?? null)
    : readCallRing(event)

/** The card of a call that is not over: incoming for the others, outgoing for the caller. */
function ongoingCard(
  root: MatrixEvent,
  ring: MatrixEvent | undefined,
  userId: string
): CallLine {
  return {
    direction: root.getSender() === userId ? 'outgoing' : 'incoming',
    isVideo: ring?.getContent()['m.call.intent'] === 'video',
    outcome: 'ongoing'
  }
}

/** The rings of the call of a root: its sender's, within 30 s of it. */
const ringsOfRoot = (
  rings: readonly MatrixEvent[],
  root: MatrixEvent
): MatrixEvent[] =>
  rings.filter(
    ring =>
      ring.getSender() === root.getSender() &&
      Math.abs(ring.getTs() - root.getTs()) <= ROOT_RING_WINDOW_MS
  )

/** The line of a ring missed (D577). */
function missedLine(ring: MatrixEvent | undefined): CallLine {
  return {
    direction: 'incoming',
    isVideo: ring?.getContent()['m.call.intent'] === 'video',
    outcome: 'missed'
  }
}

/** What the call events of a timeline say about one call. */
interface CallFacts {
  isOn: boolean
  latestAt: number
  endedRings: ReadonlySet<string | null>
}

/** The call is the current one, someone is in it and its caller did not end it. */
const isGoingOn = (own: readonly MatrixEvent[], facts: CallFacts): boolean =>
  facts.isOn &&
  own.some(ring => ring.getTs() === facts.latestAt) &&
  !own.some(ring => facts.endedRings.has(ring.getId() ?? null))

/** Moves the line or the missed ring of one call onto its root, as its card. */
function coverRoot(
  root: MatrixEvent,
  own: readonly MatrixEvent[],
  userId: string,
  facts: CallFacts,
  cover: {
    lines: Map<MatrixEvent, CallLine>
    missed: Map<MatrixEvent, MissedCall>
    cards: Map<MatrixEvent, CallLine>
  }
): void {
  const { lines, missed, cards } = cover
  const ids = new Set(own.map(ring => ring.getId()))
  const carriers = [...lines.keys(), ...missed.keys()].filter(event =>
    ids.has(ringOf(event) ?? undefined)
  )
  const isOngoing = isGoingOn(own, facts)
  const call = carriers.map(event => missed.get(event)).find(Boolean)
  const card = isOngoing
    ? ongoingCard(root, own[0], userId)
    : (carriers.map(event => lines.get(event)).find(Boolean) ??
      (call ? missedLine(own[0]) : undefined))
  for (const event of carriers) {
    lines.delete(event)
    missed.delete(event)
  }
  if (card) cards.set(root, card)
  if (call && !isOngoing) missed.set(root, call)
}

/**
 * The call of a call thread root (D105) is its card: the root says the call
 * goes on, then what the line or the missed ring of that call says (D682,
 * D577), which are then no longer listed of their own. A root has a call when
 * a ring of its sender came within 30 s of it, in either order; a call with
 * neither line nor missed ring once over leaves a plain root.
 */
export function withCallCards(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[],
  cover: CallCover,
  now: number = Date.now()
): CallCover {
  const roots = events.filter(
    event => isCallThreadRoot(event) && !event.isRedacted()
  )
  if (roots.length === 0) return cover
  const rings = events.filter(
    event => RING_EVENT_TYPES.has(event.getType()) && !event.isRedacted()
  )
  const facts: CallFacts = {
    isOn: liveMemberEvents(room, now).length > 0,
    latestAt: Math.max(...rings.map(ring => ring.getTs())),
    endedRings: new Set(
      events
        .filter(event => event.getType() === CALL_LINE_TYPE)
        .map(readCallRing)
    )
  }
  const result = {
    lines: new Map(cover.lines),
    missed: new Map(cover.missed),
    cards: new Map<MatrixEvent, CallLine>()
  }
  for (const root of roots) {
    const own = ringsOfRoot(rings, root)
    if (own.length > 0) coverRoot(root, own, userId, facts, result)
  }
  return result
}
