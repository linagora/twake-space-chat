import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import { isMessage } from './readMessages'

/** The user is named in the message, or the whole room is (`@room`). */
export function isMention(event: MatrixEvent, userId: string): boolean {
  const mentions: unknown = event.getContent()['m.mentions']
  if (typeof mentions !== 'object' || mentions === null) return false
  const { user_ids: userIds, room } = mentions as {
    user_ids?: unknown
    room?: unknown
  }
  return room === true || (Array.isArray(userIds) && userIds.includes(userId))
}

/**
 * The read state of the main timeline, computed by the client: Synapse sends
 * no notification count with sliding sync (it says it can only be right on the
 * client, because of encrypted rooms).
 *
 * Unread: the messages of other people after the read receipt of the user or
 * after their own last message, whichever is later. Only the messages the
 * client holds are counted.
 */
export function readMainState(room: Room, userId: string): TimelineReadState {
  const messages = room.getLiveTimeline().getEvents().filter(isMessage)
  const lastReadEventId = room.getReadReceiptForUserId(userId)?.eventId
  const lastOwnIndex = messages.findLastIndex(
    event => event.getSender() === userId
  )
  const receiptIndex = messages.findIndex(
    event => event.getId() === lastReadEventId
  )
  const unread = messages
    .slice(Math.max(lastOwnIndex, receiptIndex) + 1)
    .filter(event => event.getSender() !== userId)

  return {
    unreadCount: unread.length,
    mentionCount: unread.filter(event => isMention(event, userId)).length,
    latestEventId: messages.at(-1)?.getId() ?? null
  }
}
