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

  const mentions = isMuted
    ? []
    : unreadReplies.filter(event => isMention(room, event, userId))

  return {
    threadId: thread.id,
    unreadCount: isMuted ? 0 : unreadReplies.length,
    mentionCount: mentions.length,
    ...listedMentions(mentions),
    latestEventId: thread.events.at(-1)?.getId() ?? null,
    isParticipating: isFollowing,
    isMuted
  }
}

export function readThreadStates(
  room: Room,
  userId: string,
  marked: ReadonlyMap<string, string> = new Map(),
  prefs: ReadonlyMap<string, ThreadPref> = new Map(),
  isIgnored: (userId: string) => boolean = () => false,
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
