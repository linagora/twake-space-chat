import { type UnreadCount } from './readState'

const TITLE_MAX_LENGTH = 100

export interface ThreadReply {
  senderId: string
  senderName: string
  senderAvatarUrl?: string | null
  text: string
  sentAt: number
}

export interface ThreadReplier {
  userId: string
  name: string
  avatarUrl: string | null
}

export interface ThreadSummary {
  threadId: string
  title: string
  replyCount: number
  lastReply: ThreadReply | null
  repliers: ThreadReplier[]
  unread: UnreadCount
  isParticipating: boolean
  isMuted?: boolean
  isResolved?: boolean
  lastOwnReplyAt?: number
}

export interface ThreadResolution {
  isResolved: boolean
  canChange: boolean
}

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

export function sortThreadsByActivity(
  threads: readonly ThreadSummary[]
): ThreadSummary[] {
  return [...threads].sort(
    (a, b) => (b.lastReply?.sentAt ?? 0) - (a.lastReply?.sentAt ?? 0)
  )
}
