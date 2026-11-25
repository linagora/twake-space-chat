import { EventType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { CALL_LINE_TYPE } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { readCallRing } from './callCard'
import { liveMemberEvents, readDeclinedRing, readRing } from './callRing'
import { liveState } from './liveState'
import { pushActionsWithoutMaster } from './pushActionsWithoutMaster'
import { readDirectRooms } from './roomFlags'

export interface MissedCall {
  /** The last ring of the call. */
  event: MatrixEvent
  /** A press calls: a direct room, or a call others are still in. */
  canCallBack: boolean
}

interface Ring {
  event: MatrixEvent
  until: number
}

/** The rings of one call: the user may have acted since the first. */
interface RungCall {
  startedAt: number
  last: Ring
}

/** MSC4075: a ring is for the people it names, or the whole room. */
function isAimedAt(event: MatrixEvent, userId: string): boolean {
  const mentions: unknown = event.getContent()['m.mentions']
  if (!isRecord(mentions)) return false
  return (
    mentions.room === true ||
    (Array.isArray(mentions.user_ids) && mentions.user_ids.includes(userId))
  )
}

/** A room rings as its push does: never when muted (spec, push rules). */
function isNotified(room: Room, event: MatrixEvent): boolean {
  if (!room.client.pushRules) return true
  return pushActionsWithoutMaster(room.client, event).notify
}

function readRings(room: Room, userId: string): Ring[] {
  return room
    .getLiveTimeline()
    .getEvents()
    .flatMap(event => {
      if (event.getSender() === userId || event.isRedacted()) return []
      const ring = readRing(event)
      if (!ring || !isAimedAt(event, userId)) return []
      if (room.client.getIgnoredUsers().includes(event.getSender() ?? '')) {
        return []
      }
      return isNotified(room, event) ? [{ event, until: ring.until }] : []
    })
}

/** The rings of one call, each two within a lifetime (MSC4075: coalesce). */
function groupByCall(rings: readonly Ring[], declinedAt: number): RungCall[] {
  const calls: RungCall[] = []
  for (const ring of rings) {
    const at = ring.event.getTs()
    const call = calls.at(-1)
    // Ringing again after a decline is asking again: another call
    const isDeclinedSince =
      call !== undefined &&
      call.last.event.getTs() <= declinedAt &&
      declinedAt < at
    if (call && at <= call.last.until && !isDeclinedSince) call.last = ring
    else calls.push({ startedAt: at, last: ring })
  }
  return calls
}

/** The last time the user was seen in the call of the room, on any device. */
function readOwnCallAt(room: Room, userId: string): number {
  const events =
    liveState(room)?.getStateEvents(EventType.GroupCallMemberPrefix) ?? []
  return Math.max(
    0,
    ...events
      .filter(event => event.getSender() === userId)
      .map(event => event.getTs())
  )
}

/**
 * The last time the user declined in the room, on any device or from the
 * notification (MSC4075). Newer than its ring: held whenever the ring is.
 */
function readOwnDeclineAt(room: Room, userId: string): number {
  return Math.max(
    0,
    ...room
      .getLiveTimeline()
      .getEvents()
      .filter(
        event =>
          event.getSender() === userId && readDeclinedRing(event) !== null
      )
      .map(event => event.getTs())
  )
}

/** The rings its caller wrote the end of (D682): their call is over. */
function readEndedRings(room: Room): Set<string | null> {
  return new Set(
    room
      .getLiveTimeline()
      .getEvents()
      .filter(event => event.getType() === CALL_LINE_TYPE)
      .map(readCallRing)
  )
}

/**
 * The calls of a room the user did not answer: no event says so (MSC4075), so
 * the client infers it from the rings, the memberships of the call and the
 * declines of the user (D577). Only the rings the client holds count.
 */
export function readMissedCalls(
  room: Room,
  userId: string,
  now: number = Date.now()
): MissedCall[] {
  const rings = readRings(room, userId)
  if (rings.length === 0) return []
  const members = liveMemberEvents(room, now)
  if (members.some(member => member.userId === userId)) return []
  const isCallOn = members.length > 0
  const isDirect = Object.values(readDirectRooms(room.client))
    .flat()
    .includes(room.roomId)
  // A direct room rings for its lifetime (D579); a channel, until its call is
  // over or a later call starts (call card, 2026-11-25)
  const ended = readEndedRings(room)
  const isOver = (
    { last }: RungCall,
    index: number,
    all: RungCall[]
  ): boolean =>
    !isCallOn ||
    (isDirect
      ? last.until <= now
      : index < all.length - 1 || ended.has(last.event.getId() ?? null))
  const declinedAt = readOwnDeclineAt(room, userId)
  const actedAt = Math.max(readOwnCallAt(room, userId), declinedAt)
  return groupByCall(rings, declinedAt)
    .filter((call, i, all) => isOver(call, i, all) && actedAt < call.startedAt)
    .map(({ last }) => ({
      event: last.event,
      canCallBack: isDirect || isCallOn
    }))
}
