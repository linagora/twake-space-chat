import { ReceiptType, type Room, Thread } from 'matrix-js-sdk'

import { readDirectRooms } from './roomFlags'

/** A direct room: the one a DM invitation is auto-accepted into (D235). */
function isDirectRoom(room: Room): boolean {
  return Object.values(readDirectRooms(room.client)).some(ids =>
    ids.includes(room.roomId)
  )
}

/**
 * The event the user read up to, from their public or private receipt,
 * whichever is newer: with private receipts on, the unread state must still
 * count what the user marked as read.
 */
export function ownReadEventId(
  target: Room | Thread,
  userId: string
): string | undefined {
  // In a direct room, never the receipt the SDK invents at the last event of
  // the user, as their join of the room they were invited to (auto-accepted,
  // D235): what came before it is not read. In any other room a room just
  // joined counts its earlier history as read.
  const room = target instanceof Thread ? target.room : target
  const publicReceipt = target.getReadReceiptForUserId(
    userId,
    isDirectRoom(room)
  )
  const privateReceipt = target.getReadReceiptForUserId(
    userId,
    false,
    ReceiptType.ReadPrivate
  )
  if (!privateReceipt) return publicReceipt?.eventId
  if (!publicReceipt) return privateReceipt.eventId
  return privateReceipt.data.ts >= publicReceipt.data.ts
    ? privateReceipt.eventId
    : publicReceipt.eventId
}
