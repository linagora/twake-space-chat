import { type MatrixClient, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type MessageReader } from '@/domain/message'

import { mainEventsOf } from './mainTimeline'
import { displayNameOf } from './members'

export function readersOf(
  room: Room,
  event: MatrixEvent,
  userId: string | null
): string[] {
  const eventId = event.getId()
  if (!eventId) return []
  const sender = event.getSender()
  return room
    .getJoinedMembers()
    .map(member => member.userId)
    .filter(
      id => id !== userId && id !== sender && room.hasUserReadEvent(id, eventId)
    )
}

export function makeIsReadByOthers(
  room: Room,
  userId: string | null,
  events: readonly MatrixEvent[] = mainEventsOf(room)
): (event: MatrixEvent) => boolean {
  const positions = new Map<string, number>()
  events.forEach((event, index) => {
    const id = event.getId()
    if (id && !positions.has(id)) positions.set(id, index)
  })
  let best: { id: string; upTo: number } | null = null
  let second: { id: string; upTo: number } | null = null
  for (const { userId: id } of room.getJoinedMembers()) {
    if (id === userId) continue
    const upTo = furthestRead(room, events, id)
    if (!best || upTo > best.upTo) {
      second = best
      best = { id, upTo }
    } else if (!second || upTo > second.upTo) {
      second = { id, upTo }
    }
  }
  return event => {
    const position = positions.get(event.getId() ?? '')
    if (
      position === undefined ||
      event.isThreadRoot ||
      event.threadRootId !== undefined
    ) {
      return readersOf(room, event, userId).length > 0
    }
    const other = best?.id === event.getSender() ? second : best
    return other !== null && other.upTo >= position
  }
}

function furthestRead(
  room: Room,
  events: readonly MatrixEvent[],
  memberId: string
): number {
  const hasRead = (index: number): boolean => {
    const id = events[index]?.getId()
    return !!id && room.hasUserReadEvent(memberId, id)
  }
  let low = 0
  let high = events.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (hasRead(middle)) {
      found = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return found
}

export function toReader(room: Room, userId: string): MessageReader {
  return {
    userId,
    name: displayNameOf(room, userId),
    avatarUrl: room.getMember(userId)?.getMxcAvatarUrl() ?? null,
    readAt: room.getReadReceiptForUserId(userId)?.data.ts ?? null
  }
}

export function lastReadersOf(
  room: Room,
  messages: readonly MatrixEvent[],
  userId: string | null,
  isIgnored: (userId: string) => boolean = () => false,
  events: readonly MatrixEvent[] = mainEventsOf(room)
): Map<string, string[]> {
  const listed = new Set(messages)
  const stops = new Map<string, MatrixEvent>()
  let last: MatrixEvent | undefined
  for (const event of events) {
    if (listed.has(event)) last = event
    const id = event.getId()
    if (id && last) stops.set(id, last)
  }
  const newest = messages.at(-1)
  const newestId = newest?.getId()
  const placed = new Map<string, string[]>()
  for (const { userId: id } of room.getJoinedMembers()) {
    if (id === userId || isIgnored(id)) continue
    const upTo = room.getEventReadUpTo(id) ?? ''
    const stop =
      stops.get(upTo) ??
      (newestId && room.hasUserReadEvent(id, newestId) ? newest : undefined) ??
      stops.get(room.findEventById(upTo)?.threadRootId ?? '')
    const stopId = stop?.getId()
    if (!stop || !stopId || stop.getSender() === id) continue
    placed.set(stopId, [...(placed.get(stopId) ?? []), id])
  }
  return placed
}

export function lastThreadReadersOf(
  room: Room,
  replies: readonly MatrixEvent[],
  userId: string | null,
  isIgnored: (userId: string) => boolean = () => false
): Map<string, string[]> {
  const placed = new Map<string, string[]>()
  for (const { userId: id } of room.getJoinedMembers()) {
    if (id === userId || isIgnored(id)) continue
    const stop = replies[furthestRead(room, replies, id)]
    const stopId = stop?.getId()
    if (!stop || !stopId || stop.getSender() === id) continue
    placed.set(stopId, [...(placed.get(stopId) ?? []), id])
  }
  return placed
}

export function readMessageReaders(
  client: MatrixClient,
  roomId: string,
  messageId: string
): MessageReader[] {
  const room = client.getRoom(roomId)
  const event = room?.findEventById(messageId)
  const userId = client.getUserId()
  if (!room || !event) return []
  return readersOf(room, event, userId ?? null).map(id => toReader(room, id))
}
