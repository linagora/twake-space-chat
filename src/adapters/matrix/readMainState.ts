import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type TimelineReadState } from '@/domain/readState'

import { ownReadEventId } from './ownReadReceipt'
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
export function readMainState(
  room: Room,
  userId: string,
  /** What this device read a moment ago, whatever the SDK kept (see below). */
  markedEventId: string | null = null
): TimelineReadState {
  const events = room.getLiveTimeline().getEvents()
  const messages = events.filter(isMessage)
  const lastReadEventId = ownReadEventId(room, userId)
  const lastOwnIndex = events.findLastIndex(
    event => isMessage(event) && event.getSender() === userId
  )
  // The SDK drops the local echo of a receipt it cannot order against the
  // one it holds (an older event outside the loaded window, stamped later
  // by another client), and the server may echo the receipt late: the
  // receipt this device sent counts, whichever is further. Searched among
  // every event: another client may put it on a reaction or an edit, and
  // the whole window, old mentions too, would count as unread
  const receiptIndex = Math.max(
    events.findIndex(event => event.getId() === lastReadEventId),
    events.findIndex(event => event.getId() === markedEventId)
  )
  const unread = events
    .slice(Math.max(lastOwnIndex, receiptIndex) + 1)
    .filter(event => isMessage(event) && event.getSender() !== userId)

  return {
    unreadCount: unread.length,
    mentionCount: unread.filter(event => isMention(event, userId)).length,
    latestEventId: messages.at(-1)?.getId() ?? null
  }
}
