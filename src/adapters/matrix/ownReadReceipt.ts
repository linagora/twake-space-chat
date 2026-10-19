import { ReceiptType, type Room, type Thread } from 'matrix-js-sdk'

/**
 * The event the user read up to, from their public or private receipt,
 * whichever is newer: with private receipts on, the unread state must still
 * count what the user marked as read.
 */
export function ownReadEventId(
  target: Room | Thread,
  userId: string
): string | undefined {
  // Never the receipt the SDK invents at the last event of the user, as their
  // join of a room they were invited to: what came before it is not read (D186)
  const publicReceipt = target.getReadReceiptForUserId(userId, true)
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
