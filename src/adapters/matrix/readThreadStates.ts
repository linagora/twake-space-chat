import { type Room, type Thread, THREAD_RELATION_TYPE } from 'matrix-js-sdk'

import { type ThreadReadState } from '@/domain/readState'

import { isShownMessage } from './isShownMessage'
import { ownReadEventId } from './ownReadReceipt'
import { isMention } from './readMainState'

function readThread(
  room: Room,
  thread: Thread,
  userId: string,
  markedEventId: string | null
): ThreadReadState {
  const replies = thread.events.filter(
    event =>
      event.getId() !== thread.id &&
      event.getSender() !== userId &&
      isShownMessage(event)
  )
  const lastReadEventId = ownReadEventId(thread, userId)
  // As readMainState: what this device read counts, whatever the SDK kept
  const readIndex = Math.max(
    thread.events.findIndex(event => event.getId() === lastReadEventId),
    thread.events.findIndex(event => event.getId() === markedEventId)
  )
  // Without a receipt, or with one the thread does not hold, every reply by
  // someone else is unread
  const unreadReplies =
    readIndex === -1
      ? replies
      : replies.filter(event => thread.events.indexOf(event) > readIndex)

  return {
    threadId: thread.id,
    unreadCount: unreadReplies.length,
    // Sliding sync sends no count per thread: mentions are read from the
    // m.mentions of the unread replies, as in the main timeline
    mentionCount: unreadReplies.filter(event => isMention(event, userId))
      .length,
    latestEventId: thread.events.at(-1)?.getId() ?? null,
    // The author of the root follows the thread without having replied. A
    // reply of the user counts at once: the SDK forgets it when it loads a
    // new thread, until the server sends the root again
    isParticipating:
      thread.hasCurrentUserParticipated ||
      thread.rootEvent?.getSender() === userId ||
      thread.events.some(
        event =>
          event.getSender() === userId &&
          event.isRelation(THREAD_RELATION_TYPE.name)
      )
  }
}

/**
 * The read state of every thread of the room. Sliding sync sends no
 * per-thread count: it is computed from the replies the client holds and the
 * user's threaded read receipt of each thread.
 */
export function readThreadStates(
  room: Room,
  userId: string,
  /** By thread id: what this device read a moment ago. */
  marked: ReadonlyMap<string, string> = new Map()
): ThreadReadState[] {
  return room
    .getThreads()
    .map(thread =>
      readThread(room, thread, userId, marked.get(thread.id) ?? null)
    )
}
