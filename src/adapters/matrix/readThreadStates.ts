import { NotificationCountType, type Room, type Thread } from 'matrix-js-sdk'

import { type ThreadReadState } from '@/domain/readState'

import { isShownMessage } from './isShownMessage'

function readThread(
  room: Room,
  thread: Thread,
  userId: string
): ThreadReadState {
  const replies = thread.events.filter(
    event =>
      event.getId() !== thread.id &&
      event.getSender() !== userId &&
      isShownMessage(event)
  )
  const lastReadEventId = thread.getReadReceiptForUserId(userId)?.eventId
  const readIndex = thread.events.findIndex(
    event => event.getId() === lastReadEventId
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
    // ponytail: mentions come from the server counts, which sliding sync
    // does not send per thread; compute them from the push rules when needed
    mentionCount: room.getThreadUnreadNotificationCount(
      thread.id,
      NotificationCountType.Highlight
    ),
    latestEventId: thread.events.at(-1)?.getId() ?? null,
    // The author of the root follows the thread without having replied
    isParticipating:
      thread.hasCurrentUserParticipated ||
      thread.rootEvent?.getSender() === userId
  }
}

/**
 * The read state of every thread of the room. Sliding sync sends no
 * per-thread count: it is computed from the replies the client holds and the
 * user's threaded read receipt of each thread.
 */
export function readThreadStates(
  room: Room,
  userId: string
): ThreadReadState[] {
  return room.getThreads().map(thread => readThread(room, thread, userId))
}
