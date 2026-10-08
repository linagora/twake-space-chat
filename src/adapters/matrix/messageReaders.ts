import { type MatrixEvent, type Room } from 'matrix-js-sdk'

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
