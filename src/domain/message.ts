import { type Attachment } from './attachment'
import { type UndecryptableReason } from './encryption'
import { type NotificationLevel } from './notifications'
import { type Poll } from './poll'
import { type ThreadSummary } from './thread'

export interface Message {
  id: string
  senderId: string
  senderName: string
  /** `mxc://` URI of the avatar of the sender. */
  senderAvatarUrl: string | null
  /** The sender is a bot: shown with a badge. */
  isFromBot: boolean
  /** Empty when the message cannot be read. */
  text: string
  /**
   * The formatted version (`org.matrix.custom.html`), as sent: untrusted, to
   * sanitise before rendering. Null for plain text.
   */
  html: string | null
  /** Why the message cannot be read, null when it can. */
  undecryptable: UndecryptableReason | null
  /**
   * Shown as a line in place of the message: deleted for everyone, or of a
   * kind the app does not draw (a poll, a sticker). Null for a message.
   */
  notice: MessageNotice | null
  /** The file the message carries, null for a text. */
  attachment: Attachment | null
  /** A poll (D54): `text` is then its question. Absent for any other message. */
  poll?: Poll
  /** Epoch milliseconds. */
  sentAt: number
  /** Written by the signed-in user: shown on the right. */
  isOwn: boolean
  /** Somebody else has read up to this message: the double tick. */
  isReadByOthers: boolean
  /** The card shown under the message when it starts a thread. */
  thread: ThreadSummary | null
  /** The message this one answers, quoted above it. */
  replyTo: QuotedMessage | null
  /** The text shown is a correction of the one first sent. */
  isEdited: boolean
  /** One entry per emoji, the most given first. */
  reactions: readonly Reaction[]
  /** A message of the user on its way: shown at once, then sent or failed. */
  sendStatus: SendStatus
}

export type MessageNotice = 'deleted' | 'unsupported'

export type SendStatus = 'sending' | 'sent' | 'failed'

export interface QuotedMessage {
  messageId: string
  /** Null when the quoted message is not loaded (older history). */
  senderName: string | null
  text: string
}

export interface Reaction {
  /** An emoji, or any short text the sender chose. */
  key: string
  count: number
  /** The reaction of the user with this key, to take it back; null if none. */
  ownReactionId: string | null
  /** Who gave it, in the order they did; the user is among them. */
  senderNames: readonly string[]
}

/** A text a message had: the first one sent, then each correction. */
export interface MessageVersion {
  text: string
  /** Epoch milliseconds. */
  sentAt: number
}

/** The messages pinned in a room, the most recently pinned first. */
export interface RoomPins {
  messages: readonly Message[]
  /** The user may pin and unpin (power level of `m.room.pinned_events`). */
  canChange: boolean
}

/** Someone who has read a message: their receipt is on it or after it. */
export interface MessageReader {
  userId: string
  name: string
}

/**
 * The first of the `unreadCount` last messages written by others: where the
 * « New messages » separator goes. Null when none is loaded.
 */
export function findFirstUnreadId(
  messages: readonly Message[],
  unreadCount: number
): string | null {
  if (unreadCount <= 0) return null
  const fromOthers = messages.filter(message => !message.isOwn)
  return fromOthers.at(-Math.min(unreadCount, fromOthers.length))?.id ?? null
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
  notificationLevel: NotificationLevel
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
