import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { computeThreadTitle, type ThreadSummary } from '@/domain/thread'

import { readThreadStates } from './readThreadStates'

function readText(event: MatrixEvent | undefined): string {
  const body: unknown = event?.getContent().body
  return typeof body === 'string' ? body : ''
}

/** The card of every thread of the room (DECISION.md, D3). */
export function readThreadSummaries(
  room: Room,
  userId: string
): ThreadSummary[] {
  const states = new Map(
    readThreadStates(room, userId).map(state => [state.threadId, state])
  )
  return room.getThreads().map(thread => {
    const state = states.get(thread.id)
    const lastEvent = thread.events.at(-1)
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
      isParticipating: state?.isParticipating ?? false
    }
  })
}
