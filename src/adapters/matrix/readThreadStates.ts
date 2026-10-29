import { type Room, type Thread, THREAD_RELATION_TYPE } from 'matrix-js-sdk'

import { type ThreadReadState } from '@/domain/readState'
import { resolveThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import { isShownMessage } from './isShownMessage'
import { isMention } from './isShownMessage'
import { ownReadReceipt } from './ownReadReceipt'

function readThread(
  room: Room,
  thread: Thread,
  userId: string,
  markedEventId: string | null,
  pref: ThreadPref | undefined,
  isIgnored: (userId: string) => boolean
): ThreadReadState {
  const replies = thread.events.filter(
    event =>
      event.getId() !== thread.id &&
      event.getSender() !== userId &&
      !isIgnored(event.getSender() ?? '') &&
      isShownMessage(event)
  )
  const receipt = ownReadReceipt(thread, userId)
  const lastReadEventId = receipt?.eventId
  // As readMainState: what this device read counts, whatever the SDK kept
  // A reply of the user reads what came before it, as in readMainState
  const readIndex = Math.max(
    thread.events.findIndex(event => event.getId() === lastReadEventId),
    thread.events.findIndex(event => event.getId() === markedEventId),
    thread.events.findLastIndex(
      event =>
        event.getId() !== thread.id &&
        event.getSender() === userId &&
        isShownMessage(event)
    )
  )
  // Without a receipt every reply by someone else is unread; with one on a
  // reply the thread does not hold (a reload keeps part of them), the replies
  // newer than the receipt are (#865)
  const unreadReplies =
    readIndex !== -1
      ? replies.filter(event => thread.events.indexOf(event) > readIndex)
      : receipt
        ? replies.filter(event => event.getTs() > receipt.data.ts)
        : replies

  const { isFollowing, isMuted } = resolveThreadFollow(
    // The author of the root follows the thread without having replied. A
    // reply of the user counts at once: the SDK forgets it when it loads a
    // new thread, until the server sends the root again
    thread.hasCurrentUserParticipated ||
      thread.rootEvent?.getSender() === userId ||
      thread.events.some(
        event =>
          event.getSender() === userId &&
          event.isRelation(THREAD_RELATION_TYPE.name)
      ),
    pref
  )

  return {
    threadId: thread.id,
    // A muted thread counts nothing (D60)
    unreadCount: isMuted ? 0 : unreadReplies.length,
    // Sliding sync sends no count per thread: mentions are read from the
    // m.mentions of the unread replies, as in the main timeline
    mentionCount: isMuted
      ? 0
      : unreadReplies.filter(event => isMention(room, event, userId)).length,
    latestEventId: thread.events.at(-1)?.getId() ?? null,
    isParticipating: isFollowing,
    isMuted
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
  marked: ReadonlyMap<string, string> = new Map(),
  /** By thread id: what the user chose for the thread (D60). */
  prefs: ReadonlyMap<string, ThreadPref> = new Map(),
  /** People the user ignores: their replies count for nothing. */
  isIgnored: (userId: string) => boolean = () => false
): ThreadReadState[] {
  return room
    .getThreads()
    .map(thread =>
      readThread(
        room,
        thread,
        userId,
        marked.get(thread.id) ?? null,
        prefs.get(thread.id),
        isIgnored
      )
    )
}
