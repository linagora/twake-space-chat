import { type AssistantConsent } from './assistantConsent'
import { type AssistantQuestion } from './assistantQuestion'
import { isGif, type Attachment } from './attachment'
import { type CallLine } from './callLine'
import { type UndecryptableReason } from './encryption'
import { type Location } from './location'
import { type AnnouncedMeeting } from './meeting'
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
  /** A place shared (`m.location`): `text` is its description. */
  location?: Location
  /** A poll (D54): `text` is then its question. Absent for any other message. */
  poll?: Poll
  /**
   * A meeting of Twake Calendar (D769), drawn as a card: `text` is then its
   * fallback. Absent for any other message.
   */
  calendarEvent?: AnnouncedMeeting
  /**
   * A yes/no question marked by its sender; `malformed` for a mark that
   * cannot be read. Absent for any other message.
   */
  question?: AssistantQuestion | 'malformed'
  /** `/me`: an action of the sender (`m.emote`). Absent for any other message. */
  isEmote?: true
  /** It names everyone (`@room`): shown as a pill. Absent otherwise. */
  mentionsRoom?: true
  /** Opens the thread of a call in a channel (D105). Absent for any other message. */
  isCallThreadRoot?: true
  /** The message is a forward of another one. Absent for any other message. */
  isForwarded?: true
  /** A call drawn as one line (D577, D682): `text` is empty. Absent for any other message. */
  call?: CallLine
  /** Epoch milliseconds. */
  sentAt: number
  /** Written by the signed-in user: shown on the right. */
  isOwn: boolean
  /** Somebody else has read up to this message: the double tick. */
  isReadByOthers: boolean
  /**
   * Those whose newest message read is this one, shown under it (D470).
   * Absent when there is none.
   */
  lastReadBy?: readonly MessageReader[]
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
  /**
   * What the encryption did not vouch for (#1448): it arrived in the clear in
   * an encrypted room, or from a device its owner did not sign. Absent when
   * it vouches.
   */
  shield?: 'not_encrypted' | 'unverified_device'
}

/** An action of the sender, as it is drawn: « * alice waves ». */
export const describeEmote = (senderName: string, text: string): string =>
  `* ${senderName} ${text}`

export type MessageNotice =
  'deleted' | 'unsupported' | 'legacyCall' | 'missedCall'

export type SendStatus = 'sending' | 'sent' | 'failed'

export interface QuotedMessage {
  messageId: string
  /** Null when the quoted message is not loaded (older history). */
  senderName: string | null
  /** Absent with `senderName` null. */
  senderId?: string
  text: string
  /** The quoted message was deleted: the text is empty. */
  isDeleted?: true
}

export interface Reaction {
  /** An emoji, or any short text the sender chose. */
  key: string
  count: number
  /** The reaction of the user with this key, to take it back; null if none. */
  ownReactionId: string | null
  /** Who gave it, in the order they did; the user is among them. */
  senders: readonly ReactionSender[]
}

/**
 * An emoji without its variation selector: « 👍 » and « 👍️ » are one
 * reaction, whoever spelled it (the picker, Element, the defaults).
 */
export function bareEmoji(emoji: string): string {
  return emoji.replace(/\uFE0F/g, '')
}

export interface ReactionSender {
  userId?: string
  name: string
  /** `mxc://` URI of their avatar. */
  avatarUrl: string | null
}

/** A text a message had: the first one sent, then each correction. */
export interface MessageVersion {
  text: string
  /** Epoch milliseconds. */
  sentAt: number
}

/** A pinned message; `threadId`: the root of the thread it answers in. */
export type PinnedMessage = Message & { threadId?: string }

/**
 * Where a message opens: in the room, or, a reply in a thread (its root
 * `threadId`), in the window of its thread scrolled to it (D3). The keys are
 * the query of the room address. Used by: pinnedLink, buildFeed.
 */
export function messageTarget(
  eventId: string,
  threadId: string | undefined
): { thread: string; event: string } | { event: string } {
  return threadId ? { thread: threadId, event: eventId } : { event: eventId }
}

/** The message a link points at, for its quote card. */
export interface LinkedMessage {
  roomId: string
  eventId: string
  roomName: string
  senderId: string
  senderName: string
  /** `mxc://` URI of the avatar of the sender. */
  senderAvatarUrl: string | null
  sentAt: number
  /** Empty for a deleted message. */
  text: string
  isDeleted: boolean
  attachment: Attachment | null
}

/** The messages pinned in a room, the most recently pinned first. */
export interface RoomPins {
  messages: readonly PinnedMessage[]
  /** The user may pin and unpin (power level of `m.room.pinned_events`). */
  canChange: boolean
}

/** Someone who has read a message: their receipt is on it or after it. */
export interface MessageReader {
  userId: string
  name: string
  avatarUrl: string | null
  /** When their receipt was sent; null if unknown. */
  readAt: number | null
}

/**
 * The first of the `unreadCount` last messages written by others: where the
 * « New messages » separator goes. Null when none is loaded.
 */
/** Shown in the timeline, but never in the count of a room. */
const UNCOUNTED_NOTICES: ReadonlySet<MessageNotice | null> = new Set([
  'deleted',
  'unsupported',
  'legacyCall'
])

/** What the count of a room holds: from others, a message it counts. */
export const countsAsUnread = (message: Message): boolean =>
  !message.isOwn &&
  !UNCOUNTED_NOTICES.has(message.notice) &&
  // Of a call line only a missed one counts (D682); so does the ring inferred as missed (D577)
  !(
    message.call &&
    !(
      message.call.direction === 'incoming' && message.call.outcome === 'missed'
    )
  )

/**
 * The messages held may stop short of where the user stopped reading: every
 * one of others counts as unread and the server holds older ones, or the view
 * is far back and says nothing of it. A cheap test, with no request: a room
 * that holds a read message, or the own message of the user with every unread
 * one after it, has nothing to load.
 */
export function mayLackReadPoint(
  view: {
    messages: readonly Message[]
    hasOlderMessages: boolean
    hasNewerMessages: boolean
  },
  unreadCount: number
): boolean {
  if (unreadCount <= 0) return false
  if (view.hasNewerMessages) return true
  const own = view.messages.findLastIndex(message => message.isOwn)
  const afterOwn = view.messages.slice(own + 1).filter(countsAsUnread)
  if (own >= 0 && afterOwn.length >= unreadCount) return false
  return (
    view.hasOlderMessages &&
    unreadCount >= view.messages.filter(countsAsUnread).length
  )
}

export function findFirstUnreadId(
  messages: readonly Message[],
  unreadCount: number
): string | null {
  if (unreadCount <= 0) return null
  const fromOthers = messages.filter(countsAsUnread)
  return fromOthers.at(-Math.min(unreadCount, fromOthers.length))?.id ?? null
}

export interface RoomInfo {
  roomId: string
  name: string
  /** The other person of a direct room (`m.direct`); absent for any other. */
  directUserId?: string
  /** The room has an `m.room.name` of its own, which a contact name never replaces. */
  hasName?: boolean
  /** `mxc://` URI of the avatar. */
  avatarUrl: string | null
  memberCount: number
  description: string | null
  /** What the share link shows, e.g. `#stayinparis:matrix.org`. */
  shareAlias: string | null
  /**
   * The servers a link by the room id joins through (`?via=`): a room id
   * names no server since room version 12. Used when there is no alias.
   */
  shareVia?: readonly string[]
  /** Only people invited may join it (join rule `invite`). */
  isInviteOnly?: true
  /** Notifications of the room are off for the user. */
  notificationLevel: NotificationLevel
  /** The room was upgraded (`m.room.tombstone`): the id of the room that replaces it. */
  replacedBy?: string | null
  /** The room was created by an upgrade: the room it continues (`m.room.create`). */
  predecessor?: string | null
  /** Who asked to bring their assistant in, and who answered (D132). */
  assistantConsent?: AssistantConsent
}

/** The two moments fall on the same day, in the time zone of the user. */
export function isSameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

/** A message on the server and not deleted can be ticked in selection mode. */
export function isSelectable(message: Message): boolean {
  return (
    message.sendStatus === 'sent' &&
    message.notice !== 'deleted' &&
    !message.call
  )
}

/** A new author, or this long a pause, starts a group of messages. */
const GROUP_GAP_MS = 5 * 60_000

export function startsGroup(
  messages: readonly Message[],
  index: number
): boolean {
  const previous = messages[index - 1]
  const current = messages[index]
  if (!current || previous?.senderId !== current.senderId) return true
  // A call line is a bubble of its own, and what follows it starts afresh
  if (current.call || previous.call) return true
  return (
    current.sentAt - previous.sentAt > GROUP_GAP_MS ||
    startsDay(messages, index)
  )
}

/** Images sent at most this far apart show as one album. */
const ALBUM_GAP_MS = 60_000
/** ponytail: ten tiles at most, as Telegram; the rest starts another album. */
const ALBUM_MAX = 10

/** An image on the server, without a thread: it may be part of an album. */
function isAlbumImage(message: Message, hidesGifs: boolean): boolean {
  return (
    message.attachment?.kind === 'image' &&
    // A GIF of a room that has them off shows as a notice (D146)
    !(hidesGifs && isGif(message.attachment)) &&
    message.thread === null &&
    message.notice === null &&
    message.undecryptable === null &&
    message.sendStatus === 'sent'
  )
}

/**
 * The messages in runs: the images one person sent together (within a
 * minute, the same day) make one run, an album; any other message is a run
 * of its own. Images this app sent carry the send they belong to: only those
 * of the same send join (#567), two sends a second apart stay two bubbles. As the composer sends them (D89), only the first image may
 * answer a message and only the last may carry a caption. `breakBefore`
 * starts a new run, as the first unread; `hidesGifs` (D146) keeps every GIF
 * out of an album.
 */
export function groupAlbums(
  messages: readonly Message[],
  breakBefore: string | null = null,
  hidesGifs = false
): Message[][] {
  const runs: Message[][] = []
  messages.forEach((message, index) => {
    const run = runs.at(-1)
    const previous = run?.at(-1)
    const joins =
      run !== undefined &&
      previous !== undefined &&
      run.length < ALBUM_MAX &&
      message.id !== breakBefore &&
      isAlbumImage(previous, hidesGifs) &&
      previous.text === '' &&
      (previous.replyTo === null || run.length === 1) &&
      isAlbumImage(message, hidesGifs) &&
      message.replyTo === null &&
      previous.attachment?.batch === message.attachment?.batch &&
      // An album says it is forwarded as a whole (D745)
      previous.isForwarded === message.isForwarded &&
      previous.senderId === message.senderId &&
      // An album shows no shield: a marked image stays alone (#1448)
      previous.shield === undefined &&
      message.shield === undefined &&
      message.sentAt - previous.sentAt <= ALBUM_GAP_MS &&
      !startsDay(messages, index)
    if (joins) run.push(message)
    else runs.push([message])
  })
  return runs
}

/** The first message of a day: a day divider goes above it. */
export function startsDay(
  messages: readonly Message[],
  index: number
): boolean {
  const previous = messages[index - 1]
  const current = messages[index]
  return (
    current !== undefined &&
    (previous === undefined || !isSameDay(previous.sentAt, current.sentAt))
  )
}

/** A text of someone else the Scribe can translate for the reader alone. */
export function isTranslatable(message: Message): boolean {
  return (
    !message.isOwn &&
    message.text !== '' &&
    !message.undecryptable &&
    !message.notice &&
    !message.calendarEvent
  )
}

/** A text, or the caption of a file, of the user that can still be corrected. */
export function isEditable(message: Message): boolean {
  return (
    message.isOwn &&
    !message.attachment?.voice &&
    !message.location &&
    !message.poll &&
    !message.calendarEvent &&
    !message.undecryptable &&
    !message.notice
  )
}
