import { EventTimeline, type MatrixEvent, type Room } from 'matrix-js-sdk'
import { DecryptionFailureCode } from 'matrix-js-sdk/lib/crypto-api'

import { type UndecryptableReason } from '@/domain/encryption'
import { type Message, type RoomInfo } from '@/domain/message'
import { type ThreadSummary } from '@/domain/thread'

import { readAttachment, readCaption } from './matrixAttachments'
import { readThreadSummaries } from './readThreadSummaries'

export function isMessage(event: MatrixEvent): boolean {
  // An event not decrypted (yet) is still the message of somebody
  const type = event.getType()
  return (
    (type === 'm.room.message' || type === 'm.room.encrypted') &&
    !event.isRedacted() &&
    // A thread reply belongs to its thread, not to the main timeline; the
    // root of a thread stays in it (the SDK gives it its own id as root)
    (event.threadRootId === undefined || event.threadRootId === event.getId())
  )
}

function readText(event: MatrixEvent): string {
  const body: unknown = event.getContent().body
  return typeof body === 'string' ? body : ''
}

/** Why the event cannot be read, null when it can. */
export function readUndecryptableReason(
  event: MatrixEvent
): UndecryptableReason | null {
  if (!event.isDecryptionFailure()) return null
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
  return format === 'org.matrix.custom.html' && typeof body === 'string'
    ? body
    : null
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
    thread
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
    event =>
      event.getId() !== threadId &&
      ['m.room.message', 'm.room.encrypted'].includes(event.getType()) &&
      !event.isRedacted()
  )
  return [...(root ? [root] : []), ...replies].map(event =>
    toMessage(event, room, userId, null)
  )
}

export function readRoomInfo(room: Room, isMuted: boolean): RoomInfo {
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
    isMuted
  }
}
