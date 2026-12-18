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
  senderAvatarUrl: string | null
  isFromBot: boolean
  text: string
  html: string | null
  undecryptable: UndecryptableReason | null
  notice: MessageNotice | null
  attachment: Attachment | null
  location?: Location
  poll?: Poll
  calendarEvent?: AnnouncedMeeting
  question?: AssistantQuestion | 'malformed'
  isEmote?: true
  mentionsRoom?: true
  isCallThreadRoot?: true
  isForwarded?: true
  call?: CallLine
  sentAt: number
  isOwn: boolean
  isReadByOthers: boolean
  lastReadBy?: readonly MessageReader[]
  thread: ThreadSummary | null
  replyTo: QuotedMessage | null
  isEdited: boolean
  reactions: readonly Reaction[]
  sendStatus: SendStatus
  shield?: 'not_encrypted' | 'unverified_device'
}

export const describeEmote = (senderName: string, text: string): string =>
  `* ${senderName} ${text}`

export type MessageNotice =
  'deleted' | 'unsupported' | 'legacyCall' | 'missedCall'

export type SendStatus = 'sending' | 'sent' | 'failed'

export interface QuotedMessage {
  messageId: string
  senderName: string | null
  senderId?: string
  senderAvatarUrl?: string
  text: string
  isDeleted?: true
}

export interface Reaction {
  key: string
  count: number
  ownReactionId: string | null
  senders: readonly ReactionSender[]
}

export function bareEmoji(emoji: string): string {
  return emoji.replace(/\uFE0F/g, '')
}

export interface ReactionSender {
  userId?: string
  name: string
  avatarUrl: string | null
}

export interface MessageVersion {
  text: string
  sentAt: number
}

export type PinnedMessage = Message & { threadId?: string }

export function messageTarget(
  eventId: string,
  threadId: string | undefined
): { thread: string; event: string } | { event: string } {
  return threadId ? { thread: threadId, event: eventId } : { event: eventId }
}

export interface LinkedMessage {
  roomId: string
  eventId: string
  roomName: string
  senderId: string
  senderName: string
  senderAvatarUrl: string | null
  sentAt: number
  text: string
  isDeleted: boolean
  attachment: Attachment | null
}

export interface RoomPins {
  messages: readonly PinnedMessage[]
  canChange: boolean
}

export interface MessageReader {
  userId: string
  name: string
  avatarUrl: string | null
  readAt: number | null
}

const UNCOUNTED_NOTICES: ReadonlySet<MessageNotice | null> = new Set([
  'deleted',
  'unsupported',
  'legacyCall'
])

export const countsAsUnread = (message: Message): boolean =>
  !message.isOwn &&
  !UNCOUNTED_NOTICES.has(message.notice) &&
  !(
    message.call &&
    !(
      message.call.direction === 'incoming' && message.call.outcome === 'missed'
    )
  )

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
  directUserId?: string
  hasName?: boolean
  avatarUrl: string | null
  memberCount: number
  description: string | null
  shareAlias: string | null
  shareVia?: readonly string[]
  isInviteOnly?: true
  notificationLevel: NotificationLevel
  replacedBy?: string | null
  predecessor?: string | null
  assistantConsent?: AssistantConsent
  hasPins?: true
}

export function isSameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

export function lastOwnSentId(messages: readonly Message[]): string | null {
  const last = messages.findLast(
    m => m.isOwn && m.sendStatus === 'sent' && m.notice !== 'deleted'
  )
  return last?.id ?? null
}

export function isSelectable(message: Message): boolean {
  return (
    message.sendStatus === 'sent' &&
    message.notice !== 'deleted' &&
    !message.call
  )
}

const GROUP_GAP_MS = 5 * 60_000

export function startsGroup(
  messages: readonly Message[],
  index: number
): boolean {
  const previous = messages[index - 1]
  const current = messages[index]
  if (!current || previous?.senderId !== current.senderId) return true
  if (current.call || previous.call) return true
  return (
    current.sentAt - previous.sentAt > GROUP_GAP_MS ||
    startsDay(messages, index)
  )
}

const ALBUM_GAP_MS = 60_000
const ALBUM_MAX = 10

function isAlbumMedium(message: Message, hidesGifs: boolean): boolean {
  const { attachment } = message
  return (
    (attachment?.kind === 'image' || attachment?.kind === 'video') &&
    !(hidesGifs && isGif(attachment)) &&
    message.thread === null &&
    message.notice === null &&
    message.undecryptable === null &&
    message.sendStatus === 'sent'
  )
}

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
      isAlbumMedium(previous, hidesGifs) &&
      previous.text === '' &&
      (previous.replyTo === null || run.length === 1) &&
      isAlbumMedium(message, hidesGifs) &&
      message.replyTo === null &&
      previous.attachment?.batch === message.attachment?.batch &&
      previous.isForwarded === message.isForwarded &&
      previous.senderId === message.senderId &&
      previous.shield === undefined &&
      message.shield === undefined &&
      message.sentAt - previous.sentAt <= ALBUM_GAP_MS &&
      !startsDay(messages, index)
    if (joins) run.push(message)
    else runs.push([message])
  })
  return runs
}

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

export function isTranslatable(message: Message): boolean {
  return (
    !message.isOwn &&
    message.text !== '' &&
    !message.undecryptable &&
    !message.notice &&
    !message.calendarEvent
  )
}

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
