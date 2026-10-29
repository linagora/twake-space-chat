import { ReceiptType, type Room, Thread } from 'matrix-js-sdk'

import { readDirectRooms } from './roomFlags'

/**
 * A room the user was invited to and joined, auto-accepted (D235): a direct
 * room, or one whose join event follows an invitation (D248).
 * ponytail: a later change of name or avatar rewrites the member event, and
 * the room then reads as joined by choice.
 */
function isAcceptedInvite(room: Room): boolean {
  const own = room.getMember(room.client.getSafeUserId())?.events.member
  return (
    own?.getPrevContent().membership === 'invite' ||
    Object.values(readDirectRooms(room.client)).some(ids =>
      ids.includes(room.roomId)
    )
  )
}

/**
 * The event the user read up to, from their public or private receipt,
 * whichever is newer: with private receipts on, the unread state must still
 * count what the user marked as read.
 */
export function ownReadReceipt(
  target: Room | Thread,
  userId: string
): { eventId: string; data: { ts: number } } | undefined {
  // In an accepted room, never the receipt the SDK invents at the last event of
  // the user, as their join of the room they were invited to (auto-accepted,
  // D235, D248): what came before it is not read. In any other room a room
  // just joined counts its earlier history as read.
  const room = target instanceof Thread ? target.room : target
  const publicReceipt = target.getReadReceiptForUserId(
    userId,
    isAcceptedInvite(room)
  )
  const privateReceipt = target.getReadReceiptForUserId(
    userId,
    false,
    ReceiptType.ReadPrivate
  )
  if (!privateReceipt) return publicReceipt ?? undefined
  if (!publicReceipt) return privateReceipt
  return privateReceipt.data.ts >= publicReceipt.data.ts
    ? privateReceipt
    : publicReceipt
}
