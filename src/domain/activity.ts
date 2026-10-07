import { type Message } from './message'
import { sortThreadsByActivity, type ThreadSummary } from './thread'

export interface ActivityMention {
  roomId: string
  roomName: string
  message: Message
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
  senderName: string
  reactedAt: number
  /** The message reacted to. */
  message: Message
}

/** What asks for the user across rooms: mentions, reactions on their messages, and the threads they follow. */
export interface Activity {
  mentions: ActivityMention[]
  threads: ActivityThread[]
  reactions: ActivityReaction[]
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
  reactions: readonly ActivityReaction[] = []
): Activity {
  const followed = threads.filter(entry => entry.thread.isParticipating)
  const order = sortThreadsByActivity(followed.map(entry => entry.thread))
  return {
    mentions: [...mentions]
      .sort((a, b) => b.message.sentAt - a.message.sentAt)
      .slice(0, ACTIVITY_LIMIT),
    threads: order
      .map(thread => followed.find(entry => entry.thread === thread))
      .filter((entry): entry is ActivityThread => entry !== undefined)
      .slice(0, ACTIVITY_LIMIT),
    reactions: [...reactions]
      .sort((a, b) => b.reactedAt - a.reactedAt)
      .slice(0, ACTIVITY_LIMIT)
  }
}
