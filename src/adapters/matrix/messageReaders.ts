import { type MatrixClient, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type MessageReader } from '@/domain/message'

import { mainEventsOf } from './mainTimeline'
import { displayNameOf } from './members'

/**
 * The joined members, other than the user and the sender, who have read the
 * event: their receipt is on it or on a later event (`getUsersReadUpTo` only
 * knows the receipts placed exactly on the event).
 */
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

/**
 * `readersOf(...).length > 0` for many events of one room, from one pass: the
 * furthest event of the main timeline each other member has read, found by
 * a bisection (what they have read is a prefix of the timeline), asked to
 * the SDK so that its rules stay (receipts, own messages, threads). The
 * answer then is a comparison of positions. An event outside the
 * main timeline, a thread root or a thread reply goes through `readersOf`.
 */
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
  // The two furthest, so that the sender of a message can be left out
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

/** The position of the last event of the list the member has read; -1: none. */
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

/**
 * Each joined member, other than the user, under the newest of `messages`
 * they have read (D470), keyed by message id. A receipt on an event that is
 * no message (a reaction, a state) stops at the message before it; one out
 * of the loaded timeline counts only when the newest message is read. An
 * unthreaded receipt on a thread reply (a client without threads) stops at
 * the root of the thread at least. The sender of that message is left out:
 * their own message says they were there.
 */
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

/**
 * As `lastReadersOf`, for the replies of a thread: each joined member, other
 * than the user, under the newest reply they have read, keyed by reply id.
 * Left out when that reply is their own. The root is the room's, not here.
 */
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
