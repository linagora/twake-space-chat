import {
  EventStatus,
  EventTimeline,
  EventType,
  RelationType,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import { DecryptionFailureCode } from 'matrix-js-sdk/lib/crypto-api'

import { type UndecryptableReason } from '@/domain/encryption'
import { type Message, type Reaction, type RoomInfo } from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import { type ThreadSummary } from '@/domain/thread'

import { isBotMember } from './botCommands'
import { isShownMessage } from './isShownMessage'
import { readAttachment, readCaption } from './matrixAttachments'
import { readThreadSummaries } from './readThreadSummaries'

export function isMessage(event: MatrixEvent): boolean {
  return (
    isShownMessage(event) &&
    // A thread reply belongs to its thread, not to the main timeline; the
    // root of a thread stays in it (the SDK gives it its own id as root)
    (event.threadRootId === undefined || event.threadRootId === event.getId())
  )
}

/**
 * Older clients quote the answered message at the start of a reply:
 * `> <@bob:x> question` lines then a blank line. The quote is shown apart.
 */
export function stripReplyFallback(body: string): string {
  const lines = body.split('\n')
  const quoted = lines.findIndex(line => !line.startsWith('>'))
  return quoted > 0 && lines[quoted] === ''
    ? lines.slice(quoted + 1).join('\n')
    : body
}

export function stripHtmlReplyFallback(html: string): string {
  return html.replace(/^<mx-reply>[\s\S]*?<\/mx-reply>/, '')
}

/**
 * The message this one answers. A thread reply points at the previous one of
 * its thread for clients without threads (`is_falling_back`): not a quote.
 */
function readReplyId(event: MatrixEvent): string | null {
  const relation = event.getWireContent()['m.relates_to'] as
    { is_falling_back?: unknown } | undefined
  if (relation?.is_falling_back === true) return null
  return event.replyEventId ?? null
}

function readText(event: MatrixEvent): string {
  const body: unknown = event.getContent().body
  if (typeof body !== 'string') return ''
  return readReplyId(event) ? stripReplyFallback(body) : body
}

function readQuote(event: MatrixEvent, room: Room): Message['replyTo'] {
  const messageId = readReplyId(event)
  if (!messageId) return null
  const quoted = room.findEventById(messageId)
  if (!quoted) return { messageId, senderName: null, text: '' }
  return {
    messageId,
    senderName: quoted.sender?.name ?? quoted.getSender() ?? null,
    text:
      quoted.isRedacted() || quoted.isDecryptionFailure()
        ? ''
        : readText(quoted)
  }
}

function readReactions(
  event: MatrixEvent,
  room: Room,
  userId: string
): Reaction[] {
  const annotations = room.relations
    .getChildEventsForEvent(
      event.getId() ?? '',
      RelationType.Annotation,
      EventType.Reaction
    )
    ?.getSortedAnnotationsByKey()
  // A key whose reactions were all taken back stays, empty
  return (annotations ?? [])
    .filter(([, events]) => events.size > 0)
    .map(([key, events]) => ({
      key,
      count: events.size,
      ownReactionId:
        [...events]
          .find(reaction => reaction.getSender() === userId)
          ?.getId() ?? null
    }))
}

/** Why the event cannot be read, null when it can. */
export function readUndecryptableReason(
  event: MatrixEvent
): UndecryptableReason | null {
  if (!event.isDecryptionFailure()) {
    // Still encrypted and not failed: not read yet (the keys are on their
    // way); shown as unreadable rather than as an empty message
    return event.isEncrypted() && event.getClearContent() === null
      ? 'missing_keys'
      : null
  }
  switch (event.decryptionFailureReason) {
    case DecryptionFailureCode.MEGOLM_UNKNOWN_INBOUND_SESSION_ID:
    case DecryptionFailureCode.OLM_UNKNOWN_MESSAGE_INDEX:
    case DecryptionFailureCode.HISTORICAL_MESSAGE_NO_KEY_BACKUP:
    case DecryptionFailureCode.HISTORICAL_MESSAGE_BACKUP_UNCONFIGURED:
    case DecryptionFailureCode.HISTORICAL_MESSAGE_WORKING_BACKUP:
      return 'missing_keys'
    case DecryptionFailureCode.MEGOLM_KEY_WITHHELD:
    case DecryptionFailureCode.MEGOLM_KEY_WITHHELD_FOR_UNVERIFIED_DEVICE:
      return 'withheld'
    case DecryptionFailureCode.UNSIGNED_SENDER_DEVICE:
    case DecryptionFailureCode.SENDER_IDENTITY_PREVIOUSLY_VERIFIED:
      return 'untrusted_sender'
    default:
      return 'unknown'
  }
}

function readHtml(event: MatrixEvent): string | null {
  const content = event.getContent()
  const format: unknown = content.format
  const body: unknown = content.formatted_body
  if (format !== 'org.matrix.custom.html' || typeof body !== 'string') {
    return null
  }
  return readReplyId(event) ? stripHtmlReplyFallback(body) : body
}

/** Where a message sent from here is: pending, failed, or on the server. */
function readSendStatus(event: MatrixEvent): Message['sendStatus'] {
  if (!event.status || event.status === EventStatus.SENT) return 'sent'
  return event.status === EventStatus.NOT_SENT ? 'failed' : 'sending'
}

/** One message as the screens show it. */
export function toMessage(
  event: MatrixEvent,
  room: Room,
  userId: string,
  thread: ThreadSummary | null
): Message {
  const senderId = event.getSender() ?? ''
  const undecryptable = readUndecryptableReason(event)
  const attachment = undecryptable ? null : readAttachment(event)
  return {
    id: event.getId() ?? '',
    senderId,
    senderName: event.sender?.name ?? senderId,
    senderAvatarUrl: event.sender?.getMxcAvatarUrl() ?? null,
    isFromBot: isBotMember(room, senderId),
    // The SDK puts its own error message in the body of such an event
    text: undecryptable
      ? ''
      : attachment
        ? readCaption(event, attachment)
        : readText(event),
    html: undecryptable || attachment ? null : readHtml(event),
    undecryptable,
    attachment,
    sentAt: event.getTs(),
    isOwn: senderId === userId,
    isReadByOthers: room
      .getUsersReadUpTo(event)
      .some(readerId => readerId !== userId),
    thread,
    replyTo: readQuote(event, room),
    isEdited: event.replacingEventId() !== undefined,
    reactions: readReactions(event, room, userId),
    sendStatus: readSendStatus(event)
  }
}

/** The messages of the main timeline, oldest first. */
export function readMessages(room: Room, userId: string): Message[] {
  const threads = new Map(
    readThreadSummaries(room, userId).map(thread => [thread.threadId, thread])
  )
  return room
    .getLiveTimeline()
    .getEvents()
    .filter(isMessage)
    .map(event =>
      toMessage(event, room, userId, threads.get(event.getId() ?? '') ?? null)
    )
}

/** The root of a thread, then its replies, oldest first; null if unknown. */
export function readThreadMessages(
  room: Room,
  threadId: string,
  userId: string
): Message[] | null {
  const thread = room.getThread(threadId)
  if (!thread) return null
  const root = thread.rootEvent ?? room.findEventById(threadId)
  const replies = thread.events.filter(
    event => event.getId() !== threadId && isShownMessage(event)
  )
  return [...(root ? [root] : []), ...replies].map(event =>
    toMessage(event, room, userId, null)
  )
}

export function readRoomInfo(
  room: Room,
  notificationLevel: NotificationLevel
): RoomInfo {
  const topic: unknown = room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.getStateEvents('m.room.topic', '')
    ?.getContent().topic
  return {
    roomId: room.roomId,
    name: room.name,
    avatarUrl: room.getMxcAvatarUrl(),
    memberCount: room.getJoinedMemberCount(),
    description: typeof topic === 'string' && topic !== '' ? topic : null,
    shareAlias: room.getCanonicalAlias(),
    notificationLevel
  }
}
