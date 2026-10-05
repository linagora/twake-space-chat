import { type UndecryptableReason } from './encryption'
import { type ThreadSummary } from './thread'

export interface Message {
  id: string
  senderId: string
  senderName: string
  /** Empty when the message cannot be read. */
  text: string
  /** Why the message cannot be read, null when it can. */
  undecryptable: UndecryptableReason | null
  /** Epoch milliseconds. */
  sentAt: number
  /** Written by the signed-in user: shown on the right. */
  isOwn: boolean
  /** Somebody else has read up to this message: the double tick. */
  isReadByOthers: boolean
  /** The card shown under the message when it starts a thread. */
  thread: ThreadSummary | null
}

/** What the user can send: the trimmed text, or null when it is empty. */
export function normalizeMessageText(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}

export interface RoomInfo {
  roomId: string
  name: string
  /** `mxc://` URI of the avatar. */
  avatarUrl: string | null
  memberCount: number
  description: string | null
  /** What the share link shows, e.g. `#stayinparis:matrix.org`. */
  shareAlias: string | null
}
