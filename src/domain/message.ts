import { type Attachment } from './attachment'
import { type UndecryptableReason } from './encryption'
import { type ThreadSummary } from './thread'

export interface Message {
  id: string
  senderId: string
  senderName: string
  /** `mxc://` URI of the avatar of the sender. */
  senderAvatarUrl: string | null
  /** Empty when the message cannot be read. */
  text: string
  /**
   * The formatted version (`org.matrix.custom.html`), as sent: untrusted, to
   * sanitise before rendering. Null for plain text.
   */
  html: string | null
  /** Why the message cannot be read, null when it can. */
  undecryptable: UndecryptableReason | null
  /** The file the message carries, null for a text. */
  attachment: Attachment | null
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
  /** Notifications of the room are off for the user. */
  isMuted: boolean
}

/** Lower case, without accents: « Réunion » matches « reunion ». */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * Every word of the query is in the text of the message or in the name of
 * its file. An empty query matches nothing.
 */
export function matchesQuery(message: Message, query: string): boolean {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return false
  const haystack = normalizeForSearch(
    `${message.text} ${message.attachment?.name ?? ''}`
  )
  return words.every(word => haystack.includes(word))
}
