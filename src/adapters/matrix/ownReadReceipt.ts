import { ReceiptType, type Room, Thread } from 'matrix-js-sdk'

import { isShownMessage } from './isShownMessage'
import { readDirectRooms } from './roomFlags'

function isAcceptedInvite(room: Room): boolean {
  const own = room.getMember(room.client.getSafeUserId())?.events.member
  return (
    own?.getPrevContent().membership === 'invite' ||
    Object.values(readDirectRooms(room.client)).some(ids =>
      ids.includes(room.roomId)
    )
  )
}

export function ownReadEventIds(
  target: Room | Thread,
  userId: string
): string[] {
  const room = target instanceof Thread ? target.room : target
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
