import { type Message } from './message'
import { type ThreadSummary } from './thread'

export interface ActivityMention {
  roomId: string
  roomName: string
  message: Message
  /** The root of the thread it answers in; none in the main timeline. */
  threadId?: string
}

export interface ActivityThread {
  roomId: string
  roomName: string
  thread: ThreadSummary
}

/** A reaction of someone else on a message of the user. */
export interface ActivityReaction {
  roomId: string
  roomName: string
  key: string
  senderId?: string
  senderName: string
  /** `mxc://` picture of the sender; absent when none. */
  senderAvatarUrl?: string | null
  reactedAt: number
  /** The message reacted to. */
  message: Message
  /** The root of the thread the message answers in; none in the main timeline. */
  threadId?: string
}

/** A call of someone else the user did not answer (D577). */
export interface ActivityMissedCall {
  roomId: string
  roomName: string
  /** The line of the call when it has a trusted one (D682), else its ring: where the row opens the room. */
  eventId: string
  callerId: string
  callerName: string
  callerAvatarUrl: string | null
  calledAt: number
  /** A press calls: a direct room, or a call others are still in. */
  canCallBack: boolean
}

/** What asks for the user across rooms: mentions, reactions on their messages, the threads they follow and their missed calls. */
export interface Activity {
  mentions: ActivityMention[]
  threads: ActivityThread[]
  reactions: ActivityReaction[]
  missedCalls: ActivityMissedCall[]
}

/** How many of each the view shows. */
export const ACTIVITY_LIMIT = 50

/**
 * Newest mentions and reactions first; followed threads, most recently active first. A
 * thread the user does not follow is not their activity.
 */
export function buildActivity(
  mentions: readonly ActivityMention[],
  threads: readonly ActivityThread[],
  reactions: readonly ActivityReaction[] = [],
  missedCalls: readonly ActivityMissedCall[] = []
): Activity {
  const followed = threads.filter(
    entry =>
      entry.thread.isParticipating &&
      // Own last reply: nothing new to tell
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
