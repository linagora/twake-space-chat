import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { computeThreadTitle, type ThreadSummary } from '@/domain/thread'
import { type ThreadPref } from '@/domain/threadFollow'

import { isShownMessage } from './isShownMessage'
import { readThreadStates } from './readThreadStates'
import { readResolvedThreadIds } from './threadResolved'

function readText(event: MatrixEvent | undefined): string {
  const body: unknown = event?.getContent().body
  return typeof body === 'string' ? body : ''
}

/** The card of every thread of the room (DECISION.md, D3). */
export function readThreadSummaries(
  room: Room,
  userId: string,
  prefs?: ReadonlyMap<string, ThreadPref>
): ThreadSummary[] {
  const states = new Map(
    readThreadStates(room, userId, undefined, prefs).map(state => [
      state.threadId,
      state
    ])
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
        return {
          threadId: thread.id,
          title: computeThreadTitle(readText(thread.rootEvent)),
          replyCount: thread.length,
          lastReply: lastReply && {
            senderId: lastReply.getSender() ?? '',
            senderName: lastReply.sender?.name ?? lastReply.getSender() ?? '',
            text: readText(lastReply),
            sentAt: lastReply.getTs()
          },
          unread: {
            unreadCount: state?.unreadCount ?? 0,
            mentionCount: state?.mentionCount ?? 0
          },
          isParticipating: state?.isParticipating ?? false,
          isMuted: state?.isMuted ?? false,
          isResolved: resolved.has(thread.id)
        }
      })
  )
}
