import { type UnreadCount } from './readState'

const TITLE_MAX_LENGTH = 100

export interface ThreadReply {
  senderId: string
  senderName: string
  /** `mxc://` picture of the sender; absent when none. */
  senderAvatarUrl?: string | null
  text: string
  /** Epoch milliseconds. */
  sentAt: number
}

/** A person who replied in a thread: an avatar of its row. */
export interface ThreadReplier {
  userId: string
  name: string
  /** `mxc://` picture, null when the person has none. */
  avatarUrl: string | null
}

/** What the card of a thread shows under its root message (DECISION.md, D3). */
export interface ThreadSummary {
  threadId: string
  title: string
  replyCount: number
  lastReply: ThreadReply | null
  /** Each person who replied once, the most recent replier first. */
  repliers: ThreadReplier[]
  unread: UnreadCount
  /** The user wrote in the thread or follows it. */
  isParticipating: boolean
  /** Silenced by the user (DECISION.md D60). */
  isMuted?: boolean
  /** Marked resolved by someone of the room (DECISION.md D56). */
  isResolved?: boolean
  /** Epoch milliseconds of the last reply of the user that went out, if any. */
  lastOwnReplyAt?: number
}

/** Whether a thread is resolved, and whether the user may change that. */
export interface ThreadResolution {
  isResolved: boolean
  canChange: boolean
}

/**
 * A Matrix thread has no name: its title is the beginning of the root
 * message, first line only. The title of a task made from a message too
 * (`taskDraftOf`).
 */
export function computeThreadTitle(rootText: string): string {
  const firstLine =
    rootText
      .trim()
      .split(/[\r\n]/)[0]
      ?.trimEnd() ?? ''
  if (firstLine.length <= TITLE_MAX_LENGTH) return firstLine
  const cut = firstLine
    .slice(0, TITLE_MAX_LENGTH - 1)
    // Never half of an emoji (a lone surrogate)
    .replace(/[\uD800-\uDBFF]$/, '')
  return `${cut.trimEnd()}…`
}

/** Most recently active first; a thread without reply is dated by its id order. */
export function sortThreadsByActivity(
  threads: readonly ThreadSummary[]
): ThreadSummary[] {
  return [...threads].sort(
    (a, b) => (b.lastReply?.sentAt ?? 0) - (a.lastReply?.sentAt ?? 0)
  )
}
