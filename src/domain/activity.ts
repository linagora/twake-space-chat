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

/** What asks for the user across rooms: mentions, and the threads they follow. */
export interface Activity {
  mentions: ActivityMention[]
  threads: ActivityThread[]
}

/** How many of each the view shows. */
export const ACTIVITY_LIMIT = 50

/**
 * Newest mentions first; followed threads, most recently active first. A
 * thread the user does not follow is not their activity.
 */
export function buildActivity(
  mentions: readonly ActivityMention[],
  threads: readonly ActivityThread[]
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
      .slice(0, ACTIVITY_LIMIT)
  }
}
