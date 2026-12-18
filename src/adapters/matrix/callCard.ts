import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type CallLine } from '@/domain/callLine'

import type { CallCover } from './callLines'
import { liveMemberEvents, RING_EVENT_TYPES } from './callRing'
import { isCallThreadRoot } from './callThread'
import type { MissedCall } from './missedCalls'

const ROOT_RING_WINDOW_MS = 30_000

export function readCallRing(event: MatrixEvent): string | null {
  const target: unknown = event.getContent()['m.relates_to']
  const id = (target as { event_id?: unknown } | undefined)?.event_id
  return typeof id === 'string' ? id : null
}

const ringOf = (event: MatrixEvent): string | null =>
  RING_EVENT_TYPES.has(event.getType())
    ? (event.getId() ?? null)
    : readCallRing(event)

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

const ringsOfRoot = (
  rings: readonly MatrixEvent[],
  root: MatrixEvent
): MatrixEvent[] =>
  rings.filter(
    ring =>
      ring.getSender() === root.getSender() &&
      Math.abs(ring.getTs() - root.getTs()) <= ROOT_RING_WINDOW_MS
  )

function missedLine(ring: MatrixEvent | undefined): CallLine {
  return {
    direction: 'incoming',
    isVideo: ring?.getContent()['m.call.intent'] === 'video',
    outcome: 'missed'
  }
}

interface CallFacts {
  isOn: boolean
  latestAt: number
}

const isGoingOn = (own: readonly MatrixEvent[], facts: CallFacts): boolean =>
  facts.isOn && own.some(ring => ring.getTs() === facts.latestAt)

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
    latestAt: Math.max(...rings.map(ring => ring.getTs()))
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
