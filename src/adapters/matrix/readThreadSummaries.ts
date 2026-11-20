import { EventStatus, type Room } from 'matrix-js-sdk'

import { computeThreadTitle, type ThreadSummary } from '@/domain/thread'
import { type ThreadPref } from '@/domain/threadFollow'

import { isShownMessage } from './isShownMessage'
import { readBody } from './readBody'
import { readThreadStates } from './readThreadStates'
import { readResolvedThreadIds } from './threadResolved'

/** The card of every thread of the room (DECISION.md, D3). */
export function readThreadSummaries(
  room: Room,
  userId: string,
  prefs?: ReadonlyMap<string, ThreadPref>,
  /** « Follow every thread » of the room: a thread without a choice is followed. */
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
        // An edit or a reaction is not the last reply
        const lastEvent = thread.events.findLast(isShownMessage)
        const lastReply =
          lastEvent && lastEvent.getId() !== thread.id ? lastEvent : null
        // A reply on its way, or that failed, is not in the room yet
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
          // thread.length is the count of the last load of the root: sliding
          // sync does not send the root again, so the replies held count too
          replyCount: Math.max(
            thread.length,
            thread.events.filter(
              event => event.getId() !== thread.id && isShownMessage(event)
            ).length
          ),
          lastReply: lastReply && {
            senderId: lastReply.getSender() ?? '',
            senderName: lastReply.sender?.name ?? lastReply.getSender() ?? '',
            text: readBody(lastReply),
            sentAt: lastReply.getTs()
          },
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
