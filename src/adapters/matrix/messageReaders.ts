import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type MessageReader } from '@/domain/message'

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
  isIgnored: (userId: string) => boolean = () => false
): Map<string, string[]> {
  const listed = new Set(messages)
  const stops = new Map<string, MatrixEvent>()
  let last: MatrixEvent | undefined
  for (const event of room.getLiveTimeline().getEvents()) {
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
