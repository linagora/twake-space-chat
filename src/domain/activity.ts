import { type Message } from './message'
import { type ThreadSummary } from './thread'

export interface ActivityMention {
  roomId: string
  roomName: string
  message: Message
  threadId?: string
}

export interface ActivityThread {
  roomId: string
  roomName: string
  thread: ThreadSummary
}

export interface ActivityReaction {
  roomId: string
  roomName: string
  key: string
  senderId?: string
  senderName: string
  senderAvatarUrl?: string | null
  reactedAt: number
  message: Message
  threadId?: string
}

export interface ActivityMissedCall {
  roomId: string
  roomName: string
  eventId: string
  callerId: string
  callerName: string
  callerAvatarUrl: string | null
  calledAt: number
  canCallBack: boolean
}

export interface Activity {
  mentions: ActivityMention[]
  threads: ActivityThread[]
  reactions: ActivityReaction[]
  missedCalls: ActivityMissedCall[]
}

export const ACTIVITY_LIMIT = 50

export function buildActivity(
  mentions: readonly ActivityMention[],
  threads: readonly ActivityThread[],
  reactions: readonly ActivityReaction[] = [],
  missedCalls: readonly ActivityMissedCall[] = []
): Activity {
  const followed = threads.filter(
    entry =>
      entry.thread.isParticipating &&
      !(
        entry.thread.lastReply &&
        (entry.thread.lastOwnReplyAt ?? 0) >= entry.thread.lastReply.sentAt
      )
  )
  return {
    mentions: [...mentions]
      .sort((a, b) => b.message.sentAt - a.message.sentAt)
      .slice(0, ACTIVITY_LIMIT),
    threads: followed
      .sort(
        (a, b) =>
          (b.thread.lastReply?.sentAt ?? 0) - (a.thread.lastReply?.sentAt ?? 0)
      )
      .slice(0, ACTIVITY_LIMIT),
    reactions: [...reactions]
      .sort((a, b) => b.reactedAt - a.reactedAt)
      .slice(0, ACTIVITY_LIMIT),
    missedCalls: [...missedCalls]
      .sort((a, b) => b.calledAt - a.calledAt)
      .slice(0, ACTIVITY_LIMIT)
  }
}
