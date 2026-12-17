import { EventType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { isRecord } from '@/domain/json'

import { liveMemberEvents, readDeclinedRing, readRing } from './callRing'
import { liveState } from './liveState'
import { pushActionsWithoutMaster } from './pushActionsWithoutMaster'
import { readDirectRooms } from './roomFlags'

export interface MissedCall {
  event: MatrixEvent
  canCallBack: boolean
}

interface Ring {
  event: MatrixEvent
  until: number
}

interface RungCall {
  startedAt: number
  last: Ring
}

function isAimedAt(event: MatrixEvent, userId: string): boolean {
  const mentions: unknown = event.getContent()['m.mentions']
  if (!isRecord(mentions)) return false
  return (
    mentions.room === true ||
    (Array.isArray(mentions.user_ids) && mentions.user_ids.includes(userId))
  )
}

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

function groupByCall(rings: readonly Ring[], declinedAt: number): RungCall[] {
  const calls: RungCall[] = []
  for (const ring of rings) {
    const at = ring.event.getTs()
    const call = calls.at(-1)
    const isDeclinedSince =
      call !== undefined &&
      call.last.event.getTs() <= declinedAt &&
      declinedAt < at
    if (call && at <= call.last.until && !isDeclinedSince) call.last = ring
    else calls.push({ startedAt: at, last: ring })
  }
  return calls
}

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
  const isOver = (
    { last }: RungCall,
    index: number,
    all: RungCall[]
  ): boolean =>
    !isCallOn || (isDirect ? last.until <= now : index < all.length - 1)
  const declinedAt = readOwnDeclineAt(room, userId)
  const actedAt = Math.max(readOwnCallAt(room, userId), declinedAt)
  return groupByCall(rings, declinedAt)
    .filter((call, i, all) => isOver(call, i, all) && actedAt < call.startedAt)
    .map(({ last }) => ({
      event: last.event,
      canCallBack: isDirect || isCallOn
    }))
}
