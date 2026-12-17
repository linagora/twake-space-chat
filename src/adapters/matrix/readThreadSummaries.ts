import { EventStatus, type MatrixEvent, type Room } from 'matrix-js-sdk'

import {
  computeThreadTitle,
  type ThreadReplier,
  type ThreadSummary
} from '@/domain/thread'
import { type ThreadPref } from '@/domain/threadFollow'

import { isShownMessage } from './isShownMessage'
import { withAvatar } from './members'
import { readBody } from './readBody'
import { readThreadStates } from './readThreadStates'
import { readResolvedThreadIds } from './threadResolved'

function readRepliers(replies: readonly MatrixEvent[]): ThreadReplier[] {
  const repliers = new Map<string, ThreadReplier>()
  for (const reply of replies.toReversed()) {
    const userId = reply.getSender() ?? ''
    if (repliers.has(userId)) continue
    repliers.set(userId, {
      userId,
      name: reply.sender?.name ?? userId,
      avatarUrl: reply.sender?.getMxcAvatarUrl() ?? null
    })
  }
  return [...repliers.values()]
}

export function readThreadSummaries(
  room: Room,
  userId: string,
  prefs?: ReadonlyMap<string, ThreadPref>,
  followsAllThreads = false
): ThreadSummary[] {
  const states = new Map(
    readThreadStates(
      room,
      userId,
      undefined,
      prefs,
      undefined,
      followsAllThreads
    ).map(state => [state.threadId, state])
  )
  const resolved = readResolvedThreadIds(room)
  return (
    room
      .getThreads()
      // A thread opened on a message, with no reply sent yet, is not one:
      // the client made it for the first reply (no card, no row)
      .filter(
        thread =>
          thread.length > 0 ||
          thread.events.some(
            event => event.getId() !== thread.id && isShownMessage(event)
          )
      )
      .map(thread => {
        const state = states.get(thread.id)
        const replies = thread.events.filter(
          event => event.getId() !== thread.id && isShownMessage(event)
        )
        const lastEvent = thread.events.findLast(isShownMessage)
        const lastReply =
          lastEvent && lastEvent.getId() !== thread.id ? lastEvent : null
        const lastOwnReply = thread.events.findLast(
          event =>
            event.getId() !== thread.id &&
            event.getSender() === userId &&
            (!event.status || event.status === EventStatus.SENT) &&
            isShownMessage(event)
        )
        return {
          threadId: thread.id,
          title: computeThreadTitle(readBody(thread.rootEvent)),
          replyCount: Math.max(thread.length, replies.length),
          lastReply: lastReply && {
            senderId: lastReply.getSender() ?? '',
            senderName: lastReply.sender?.name ?? lastReply.getSender() ?? '',
            ...withAvatar(lastReply.sender?.getMxcAvatarUrl()),
            text: readBody(lastReply),
            sentAt: lastReply.getTs()
          },
          repliers: readRepliers(replies),
          unread: {
            unreadCount: state?.unreadCount ?? 0,
            mentionCount: state?.mentionCount ?? 0
          },
          isParticipating: state?.isParticipating ?? false,
          isMuted: state?.isMuted ?? false,
          isResolved: resolved.has(thread.id),
          lastOwnReplyAt: lastOwnReply?.getTs()
        }
      })
  )
}
