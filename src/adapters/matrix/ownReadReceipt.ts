import { ReceiptType, type Room, Thread } from 'matrix-js-sdk'

import { isShownMessage } from './isShownMessage'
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
 * The events the user read up to: their public receipt, the receipt the SDK
 * made up at their last event, and their private receipt. The caller keeps
 * the furthest it holds. The SDK keeps the one it made up over the one the
 * server sent when it cannot order them (the receipt came while the thread
 * was being fetched again after a reload), though it is older (D510); and the
 * time of a receipt says when it was sent, not what it reads.
 */
export function ownReadEventIds(
  target: Room | Thread,
  userId: string
): string[] {
  // In an accepted room, never the receipt the SDK invents at the last event of
  // the user, as their join of the room they were invited to (auto-accepted,
  // D235, D248): what came before it is not read. In any other room a room
  // just joined counts its earlier history as read.
  const room = target instanceof Thread ? target.room : target
  // The SDK makes that receipt up at any event of the user, a space link or a
  // new topic as well: only what the user writes reads the room
  const synthesized = isAcceptedInvite(room)
    ? null
    : target.getReadReceiptForUserId(userId)
  const event = synthesized && room.findEventById(synthesized.eventId)
  const isWritten = event ? isShownMessage(event) : false
  return [
    target.getReadReceiptForUserId(userId, true),
    isWritten ? synthesized : null,
    target.getReadReceiptForUserId(userId, false, ReceiptType.ReadPrivate)
  ].flatMap(receipt => (receipt ? [receipt.eventId] : []))
}
