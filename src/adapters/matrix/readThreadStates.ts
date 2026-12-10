import {
  type MatrixEvent,
  type Room,
  type Thread,
  THREAD_RELATION_TYPE
} from 'matrix-js-sdk'

import { type ThreadReadState } from '@/domain/readState'
import { resolveThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import { isMention, isShownMessage, listedMentions } from './isShownMessage'
import { ownReadEventIds } from './ownReadReceipt'

/**
 * The user takes part in the thread. The author of the root follows it
 * without having replied. A reply of the user counts at once: the SDK forgets
 * it when it loads a new thread, until the server sends the root again
 */
export function isTakingPart(thread: Thread, userId: string): boolean {
  return (
    thread.hasCurrentUserParticipated ||
    thread.rootEvent?.getSender() === userId ||
    thread.events.some(
      event =>
        event.getSender() === userId &&
        event.isRelation(THREAD_RELATION_TYPE.name)
    )
  )
}

function readThread(
  room: Room,
  thread: Thread,
  userId: string,
  markedEventId: string | null,
  pref: ThreadPref | undefined,
  isIgnored: (userId: string) => boolean,
  followsAllThreads: boolean
): ThreadReadState {
  const replies = thread.events.filter(
    event =>
      event.getId() !== thread.id &&
      event.getSender() !== userId &&
      !isIgnored(event.getSender() ?? '') &&
      isShownMessage(event)
  )
  // As readMainState: the furthest receipt held, and what this device read,
  // whatever the SDK kept (D510). A reply of the user reads what came before
  // it, as in readMainState
  const readIndex = Math.max(
    ...[...ownReadEventIds(thread, userId), markedEventId].map(id =>
      thread.events.findIndex(event => event.getId() === id)
    ),
    thread.events.findLastIndex(
      event =>
        event.getId() !== thread.id &&
        event.getSender() === userId &&
        isShownMessage(event)
    )
  )
  // Without a receipt, or with one the thread does not hold, every reply by
  // someone else is unread
  const positions = new Map<MatrixEvent, number>()
  thread.events.forEach((event, index) => {
    if (!positions.has(event)) positions.set(event, index)
  })
  const unreadReplies =
    readIndex === -1
      ? replies
      : replies.filter(event => (positions.get(event) ?? -1) > readIndex)

  const { isFollowing, isMuted } = resolveThreadFollow(
    isTakingPart(thread, userId),
    pref,
    followsAllThreads
  )

  // Sliding sync sends no count per thread: mentions are read from the
  // m.mentions of the unread replies, as in the main timeline
  const mentions = isMuted
    ? []
    : unreadReplies.filter(event => isMention(room, event, userId))

  return {
    threadId: thread.id,
    // A muted thread counts nothing (D60)
    unreadCount: isMuted ? 0 : unreadReplies.length,
    mentionCount: mentions.length,
    ...listedMentions(mentions),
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
  isIgnored: (userId: string) => boolean = () => false,
  /** « Follow every thread » of the room: a thread without a choice is followed. */
  followsAllThreads = false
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
        isIgnored,
        followsAllThreads
      )
    )
}
