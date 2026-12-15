import {
  Direction,
  EventStatus,
  EventType,
  Filter,
  JoinRule,
  RelationType,
  type EventTimeline,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type RoomMember
} from 'matrix-js-sdk'
import { DecryptionFailureCode } from 'matrix-js-sdk/lib/crypto-api'

import { type Attachment } from '@/domain/attachment'
import { type UndecryptableReason } from '@/domain/encryption'
import {
  BOT_COMMAND_KEY,
  FORWARDED_KEY,
  LOCATION_KEY,
  MEETING_KEY,
  TWAKE_KEY_PREFIX
} from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { parseGeoUri, type Location } from '@/domain/location'
import {
  readMeetingContent,
  toMeetingContent,
  type AnnouncedMeeting
} from '@/domain/meeting'
import { EVERYONE_IN_TEXT } from '@/domain/mention'
import {
  bareEmoji,
  type Message,
  type Reaction,
  type RoomInfo
} from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import {
  toPreviewText,
  type RoomPreview,
  type RoomReaction
} from '@/domain/roomPreview'
import { stripBidi } from '@/domain/text'
import { type ThreadSummary } from '@/domain/thread'
import { type ThreadPref } from '@/domain/threadFollow'

import { isSpaceManaged, spaceBridgeOf } from './MatrixRoomManagement'
import { readAssistantConsent } from './assistantConsent'
import { readAssistantQuestion } from './assistantQuestion'
import { isBotMember, peopleOfRoom } from './botCommands'
import { readCall, readCallCover, readCallEvent } from './callLines'
import { RING_EVENT_TYPES, isQuietCall } from './callRing'
import { isCallThreadRoot } from './callThread'
import { MSC2723_FORWARDED_KEYS, isForwarded } from './forwarded'
import { isInMainTimeline, isMessage, isShownMessage } from './isShownMessage'
import { liveState } from './liveState'
import { mainEventsOf } from './mainTimeline'
import { hasMediaFile, readAttachment, readCaption } from './matrixAttachments'
import { authorOf, displayNameOf, withAvatar } from './members'
import {
  lastReadersOf,
  lastThreadReadersOf,
  readersOf,
  toReader
} from './messageReaders'
import { START_TYPES, isPollStart, readPoll, readPollStart } from './polls'
import { readBody } from './readBody'
import { makeReadLookup, type ReadLookup } from './readLookup'
import { readThreadSummaries } from './readThreadSummaries'
import { redactionsInFlight } from './redactionsInFlight'

/**
 * Kinds of events the app does not draw, shown as a line so that the
 * conversation stays readable. A poll is drawn (D54); not its answers (a
 * vote), one per answer.
 */
const UNSUPPORTED_TYPES = new Set(['m.sticker', 'm.call.invite'])
/** The call of Element Web before MatrixRTC: a line, no answer, no unread. */
const LEGACY_CALL_INVITE = 'm.call.invite'

function isUnsupportedMessage(event: MatrixEvent): boolean {
  return UNSUPPORTED_TYPES.has(event.getType()) && !event.isRedacted()
}

/**
 * A message deleted for everyone: the list says so rather than hide it. An
 * encrypted one may have been a reaction: once deleted, nothing tells, since
 * Synapse strips its content and the SDK drops what it had decrypted.
 */
function isDeletedMessage(event: MatrixEvent): boolean {
  const type = event.getType()
  return (
    event.isRedacted() &&
    (type === 'm.room.message' || type === 'm.room.encrypted')
  )
}

/**
 * Older clients quote the answered message at the start of a reply:
 * `> <@bob:x> question` lines then a blank line. The quote is shown apart.
 */
function stripReplyFallback(body: string): string {
  const lines = body.split('\n')
  const quoted = lines.findIndex(line => !line.startsWith('>'))
  return quoted > 0 && lines[quoted] === ''
    ? lines.slice(quoted + 1).join('\n')
    : body
}

/**
 * The message names everyone: `m.mentions.room` (spec v1.7); without
 * `m.mentions` (older clients), « @room » in the text, as the legacy push
 * rule reads it.
 */
function mentionsRoom(event: MatrixEvent): boolean {
  const content = event.getContent()
  const mentions: unknown = content['m.mentions']
  if (typeof mentions === 'object' && mentions !== null) {
    return (mentions as { room?: unknown }).room === true
  }
  return typeof content.body === 'string' && EVERYONE_IN_TEXT.test(content.body)
}

function stripHtmlReplyFallback(html: string): string {
  return html.replace(/^<mx-reply>[\s\S]*?<\/mx-reply>/, '')
}

/**
 * The content of a message sent again elsewhere: the same text or file (an
 * encrypted file keeps its key), without what ties it to its room: no reply,
 * no edit, nobody mentioned again, no command for a bot, and none of our own
 * marks (`app.twake.*`: a call thread, a question, a batch) that would give
 * the copy a role it never had, but the meeting of Calendar, re-written as read
 * (no address another client put in it). An incoming forward mark of MSC2723 is
 * dropped (it holds the origin room and sender).
 */
export function toCopiedContent(
  content: Record<string, unknown>,
  isReply: boolean = content['m.relates_to'] !== undefined
): Record<string, unknown> {
  const {
    'm.relates_to': _relation,
    'm.new_content': _replacement,
    'm.mentions': _mentions,
    [BOT_COMMAND_KEY]: _command,
    ...kept
  } = content
  const rest = Object.fromEntries(
    Object.entries(kept).filter(
      ([key]) =>
        !key.startsWith(TWAKE_KEY_PREFIX) &&
        !(MSC2723_FORWARDED_KEYS as readonly string[]).includes(key)
    )
  )
  const copied: Record<string, unknown> = { ...rest, 'm.mentions': {} }
  // Any member writes the key: the copy carries the meeting as read, never
  // what another client put in it (an address); nothing if it is no meeting
  const meeting = readMeetingContent(kept[MEETING_KEY])
  if (meeting) copied[MEETING_KEY] = toMeetingContent(meeting)
  if (typeof rest.body === 'string' && isReply) {
    copied.body = stripReplyFallback(rest.body)
  }
  if (typeof rest.formatted_body === 'string') {
    copied.formatted_body = stripHtmlReplyFallback(rest.formatted_body)
  }
  return copied
}

/** A copy that says it is a forward: it gets our own mark. */
export function toForwardedContent(
  content: Record<string, unknown>
): Record<string, unknown> {
  return { ...toCopiedContent(content), [FORWARDED_KEY]: {} }
}

/** The ids of `m.room.pinned_events`, in the order of the list. */
export function readPinnedIds(content: unknown): string[] {
  const pinned = isRecord(content) ? content.pinned : null
  return Array.isArray(pinned)
    ? pinned.filter((id): id is string => typeof id === 'string')
    : []
}

/** The text of a version of a message, its reply quote taken off. */
export function readVersionText(content: unknown): string {
  const body =
    isRecord(content) && typeof content.body === 'string' ? content.body : ''
  return stripReplyFallback(body)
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
  const body = readBody(event)
  return readReplyId(event) ? stripReplyFallback(body) : body
}

function readQuote(
  event: MatrixEvent,
  room: Room,
  lookup?: ReadLookup,
  // A message out of the room, fetched apart
  fetched?: (eventId: string) => MatrixEvent | undefined
): Message['replyTo'] {
  const messageId = readReplyId(event)
  if (!messageId) return null
  const quoted =
    (lookup ? lookup.findEvent(messageId) : room.findEventById(messageId)) ??
    fetched?.(messageId)
  if (!quoted) return { messageId, senderName: null, text: '' }
  const senderId = quoted.getSender()
  const author = authorOf(room, quoted)
  const senderAvatarUrl = author?.getMxcAvatarUrl()
  return {
    messageId,
    ...(quoted.isRedacted() ? { isDeleted: true } : {}),
    ...(senderId ? { senderId } : {}),
    ...(senderAvatarUrl ? { senderAvatarUrl } : {}),
    senderName: author?.name ?? senderId ?? null,
    text:
      quoted.isRedacted() || quoted.isDecryptionFailure()
        ? ''
        : // A file without caption is quoted by its name
          readText(quoted) || (readAttachment(quoted)?.name ?? '')
  }
}

/** Spellings of one emoji (with or without U+FE0F) are one chip. */
function groupBySpelling(
  annotations: Iterable<[string, Iterable<MatrixEvent>]> | null | undefined,
  isIgnored: (userId: string) => boolean,
  isBeingRedacted: (eventId: string) => boolean
): { key: string; events: MatrixEvent[] }[] {
  const groups = new Map<string, { key: string; events: MatrixEvent[] }>()
  for (const [key, all] of annotations ?? []) {
    const group = groups.get(bareEmoji(key)) ?? { key, events: [] }
    group.events.push(
      ...[...all].filter(
        reaction =>
          !isIgnored(reaction.getSender() ?? '') &&
          // Never sent, so nothing to take back; or being taken back
          reaction.status !== EventStatus.NOT_SENT &&
          !isBeingRedacted(reaction.getId() ?? '')
      )
    )
    groups.set(bareEmoji(key), group)
  }
  return [...groups.values()]
}

/** A single message read has no lookup: scan the timeline once for it. */
function redactionTest(
  room: Room,
  lookup?: ReadLookup
): (eventId: string) => boolean {
  if (lookup) return id => lookup.isBeingRedacted(id)
  const inFlight = redactionsInFlight(mainEventsOf(room))
  return id => inFlight.has(id)
}

function readReactions(
  event: MatrixEvent,
  room: Room,
  userId: string,
  isIgnored: (userId: string) => boolean,
  lookup?: ReadLookup
): Reaction[] {
  if (event.isRedacted()) return []
  const annotations = room.relations
    .getChildEventsForEvent(
      event.getId() ?? '',
      RelationType.Annotation,
      EventType.Reaction
    )
    ?.getSortedAnnotationsByKey()
  // A key whose reactions were all taken back, or all by ignored people,
  // is not shown
  return groupBySpelling(annotations, isIgnored, redactionTest(room, lookup))
    .filter(({ events }) => events.length > 0)
    .map(({ key, events }) => ({
      key,
      count: events.length,
      ownReactionId:
        events.find(reaction => reaction.getSender() === userId)?.getId() ??
        null,
      senders: events
        .sort((a, b) => a.getTs() - b.getTs())
        .map(reaction => {
          const sender = reaction.getSender() ?? ''
          return {
            userId: sender,
            name: displayNameOf(room, sender),
            avatarUrl: room.getMember(sender)?.getMxcAvatarUrl() ?? null
          }
        })
    }))
}

/** Why the event cannot be read, null when it can or was deleted. */
function readUndecryptableReason(
  event: MatrixEvent
): UndecryptableReason | null {
  // Nothing is left to decrypt: no key would bring a deleted message back
  if (event.isRedacted()) return null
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
      return 'missing_keys'
    case DecryptionFailureCode.HISTORICAL_MESSAGE_NO_KEY_BACKUP:
    case DecryptionFailureCode.HISTORICAL_MESSAGE_BACKUP_UNCONFIGURED:
    case DecryptionFailureCode.HISTORICAL_MESSAGE_WORKING_BACKUP:
      return 'historical'
    case DecryptionFailureCode.HISTORICAL_MESSAGE_USER_NOT_JOINED:
      return 'before_joined'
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

/**
 * A line in place of the message: deleted, of a kind not drawn here, or a
 * message without anything to show (a type of message from another client)
 */
function readNotice(
  event: MatrixEvent,
  undecryptable: UndecryptableReason | null
): Message['notice'] {
  if (event.isRedacted()) return 'deleted'
  if (undecryptable) return null
  if (event.getType() === LEGACY_CALL_INVITE) return 'legacyCall'
  // Only the rings of a missed call are listed (D577)
  if (RING_EVENT_TYPES.has(event.getType()))
    return isQuietCall(event) ? null : 'missedCall'
  // The call event of the caller is a line, not a notice
  if (readCallEvent(event)) return null
  // A poll is drawn, unless its content is not one (D54)
  if (isPollStart(event))
    return readPollStart(event.getContent()) ? null : 'unsupported'
  if (event.getType() !== 'm.room.message') return 'unsupported'
  const content = event.getContent()
  const { body, msgtype } = content
  // A file is drawn from its file: the Twake Flutter client sends one
  // without a caption with an empty body and its name in `filename`
  if (readAttachment(event) && hasMediaFile(content)) return null
  return typeof body === 'string' && body !== '' && typeof msgtype === 'string'
    ? null
    : 'unsupported'
}

/** The place of an `m.location`, from `geo_uri` or its MSC3488 form. */
function readLocation(event: MatrixEvent): Location | null {
  const content = event.getContent()
  if (content.msgtype !== 'm.location') return null
  const unstable: unknown = content[LOCATION_KEY]
  return parseGeoUri(
    content.geo_uri ?? (isRecord(unstable) ? unstable.uri : undefined)
  )
}

/** The meeting of Twake Calendar a text announces, read as untrusted. */
function readMeeting(event: MatrixEvent): AnnouncedMeeting | null {
  const content = event.getContent()
  return content.msgtype === 'm.text'
    ? readMeetingContent(content[MEETING_KEY])
    : null
}

/** One message as the screens show it. */
export function toMessage(
  event: MatrixEvent,
  room: Room,
  userId: string,
  thread: ThreadSummary | null,
  // The ignore list as synced; MatrixTimelines passes the one just saved
  isIgnored: (userId: string) => boolean = id =>
    room.client.getIgnoredUsers().includes(id),
  // Indexes of the whole read; without them each message scans the room
  lookup?: ReadLookup,
  fetched?: (eventId: string) => MatrixEvent | undefined
): Message {
  const senderId = event.getSender() ?? ''
  const author = authorOf(room, event)
  const undecryptable = readUndecryptableReason(event)
  const notice = readNotice(event, undecryptable)
  const attachment = undecryptable || notice ? null : readAttachment(event)
  const poll =
    undecryptable || notice ? null : readPoll(event, room, userId, lookup)
  const location = undecryptable || notice ? null : readLocation(event)
  const call = readCall(event)
  const question = undecryptable || notice ? null : readAssistantQuestion(event)
  const calendarEvent = undecryptable || notice ? null : readMeeting(event)
  return {
    id: event.getId() ?? '',
    senderId,
    senderName: stripBidi(author?.name ?? senderId),
    senderAvatarUrl: author?.getMxcAvatarUrl() ?? null,
    isFromBot: isBotMember(room, senderId),
    // The SDK puts its own error message in the body of such an event
    text:
      undecryptable || notice || call
        ? ''
        : poll
          ? poll.question
          : attachment
            ? readCaption(event, attachment)
            : readText(event),
    ...(poll ? { poll } : {}),
    ...(location ? { location } : {}),
    ...(call ? { call } : {}),
    ...(question ? { question } : {}),
    ...(calendarEvent ? { calendarEvent } : {}),
    ...(!undecryptable && !notice && event.getContent().msgtype === 'm.emote'
      ? { isEmote: true }
      : {}),
    ...(!undecryptable && !notice && mentionsRoom(event)
      ? { mentionsRoom: true }
      : {}),
    ...(!undecryptable && !notice && isCallThreadRoot(event)
      ? { isCallThreadRoot: true }
      : {}),
    ...(!undecryptable && !notice && isForwarded(event)
      ? { isForwarded: true }
      : {}),
    // The caption of a file keeps its formatting (mentions) as a text does
    html:
      undecryptable ||
      notice ||
      (attachment && readCaption(event, attachment) === '')
        ? null
        : readHtml(event),
    undecryptable,
    notice,
    attachment,
    sentAt: event.getTs(),
    isOwn: senderId === userId,
    isReadByOthers: lookup
      ? lookup.isReadByOthers(event)
      : readersOf(room, event, userId).length > 0,
    thread,
    replyTo: readQuote(event, room, lookup, fetched),
    isEdited: event.replacingEventId() !== undefined,
    reactions: readReactions(event, room, userId, isIgnored, lookup),
    sendStatus: readSendStatus(event)
  }
}

const isListedMessage = (event: MatrixEvent): boolean =>
  (isShownMessage(event) || isDeletedMessage(event)) && isInMainTimeline(event)

/** The last message of the main timeline, deleted ones included. */
export function findLastMessage(
  room: Room,
  isIgnored: (userId: string) => boolean = () => false
): MatrixEvent | undefined {
  return room
    .getLiveTimeline()
    .getEvents()
    .findLast(
      event => isListedMessage(event) && !isIgnored(event.getSender() ?? '')
    )
}

/**
 * Time of the latest message of the room, a reply in a thread included: the
 * list ranks by it, the preview stays the last message of the main timeline.
 */
export function findLastActivityTs(
  room: Room,
  last: MatrixEvent | undefined,
  isIgnored: (userId: string) => boolean = () => false
): number | undefined {
  const isListed = (event: MatrixEvent): boolean =>
    (isShownMessage(event) || isDeletedMessage(event)) &&
    !isIgnored(event.getSender() ?? '')
  const times = room
    .getThreads()
    .map(thread => thread.lastReply(isListed)?.getTs())
  if (last) times.push(last.getTs())
  const known = times.filter((ts): ts is number => ts !== undefined)
  return known.length > 0 ? Math.max(...known) : undefined
}

/**
 * The last reaction of someone else to a message of the user, sent after
 * `after` (the last message of the room): the list shows it in its place.
 */
export function findLastReactionToMe(
  room: Room,
  userId: string,
  after: MatrixEvent | undefined,
  isIgnored: (userId: string) => boolean = () => false
): RoomReaction | null {
  const events = room.getLiveTimeline().getEvents()
  const from = after ? events.indexOf(after) : -1
  // ponytail: the live timeline only; an encrypted reaction not decrypted
  // yet is skipped until it is
  const reaction = events.slice(from + 1).findLast(event => {
    const sender = event.getSender() ?? ''
    const targetId = event.getRelation()?.event_id
    return (
      event.getType() === 'm.reaction' &&
      !event.isRedacted() &&
      sender !== userId &&
      !isIgnored(sender) &&
      targetId !== undefined &&
      room.findEventById(targetId)?.getSender() === userId
    )
  })
  return reaction
    ? {
        key: reaction.getRelation()?.key ?? '',
        senderId: reaction.getSender() ?? '',
        senderName: displayNameOf(room, reaction.getSender() ?? ''),
        sentAt: reaction.getTs()
      }
    : null
}

/** Events older than the timeline still wait on the server. */
export function hasHistoryBeyond(timeline: EventTimeline): boolean {
  // A new room gets a pagination token from the sync, but its history
  // starts at its creation, already in the timeline.
  if (timeline.getEvents().some(event => event.getType() === 'm.room.create'))
    return false
  return (timeline.getPaginationToken(Direction.Backward) ?? null) !== null
}

/** What a message of the list is made of, asked to the server beyond the sync. */
export const MESSAGE_TYPES = [
  EventType.RoomMessage,
  EventType.RoomMessageEncrypted,
  ...START_TYPES
]
// Edits and thread replies share these types: a few, to reach a message
const BEYOND_SYNC_PAGE = 10

/**
 * The last message the server holds, for a room whose sync window has none:
 * what the Flutter client asks too (`/messages` filtered on message types).
 */
export const fetchLastMessage = (
  client: MatrixClient,
  roomId: string
): Promise<MatrixEvent | undefined> =>
  fetchEdgeMessage(client, roomId, Direction.Backward)

/**
 * The first message the user can see: one `/messages?dir=f` without `from`
 * (Matrix spec v1.3+: the server starts at the first event visible to the
 * user), asked once, never by paging the room back (D319).
 */
export const fetchFirstMessage = (
  client: MatrixClient,
  roomId: string
): Promise<MatrixEvent | undefined> =>
  fetchEdgeMessage(client, roomId, Direction.Forward)

async function fetchEdgeMessage(
  client: MatrixClient,
  roomId: string,
  direction: Direction
): Promise<MatrixEvent | undefined> {
  const filter = new Filter(client.getUserId())
  filter.setDefinition({ room: { timeline: { types: MESSAGE_TYPES } } })
  const response = await client.createMessagesRequest(
    roomId,
    null,
    BEYOND_SYNC_PAGE,
    direction,
    filter
  )
  return response.chunk.map(client.getEventMapper()).find(isListedMessage)
}

/** `readAttachment` invents « file » when the event holds no name */
function hasFileName(event: MatrixEvent): boolean {
  const { filename, body } = event.getContent()
  return (
    typeof filename === 'string' || (typeof body === 'string' && body !== '')
  )
}

/**
 * The text of a preview: nothing for a message hidden (deleted, not
 * decrypted), the question of a poll, the caption of a file or, for a file
 * of kind `file` without one, its name (Clément, 2026-12-02), marked
 * `isFileName` so that the row draws it literally. Image, video, audio and
 * voice keep their word. A name absent or blank gives no text.
 */
function previewText(
  event: MatrixEvent,
  isHidden: boolean,
  attachment: Attachment | null,
  question: string | undefined
): Pick<RoomPreview, 'text' | 'isFileName'> {
  if (isHidden) return { text: '' }
  if (question !== undefined) return { text: toPreviewText(question) }
  if (!attachment) return { text: toPreviewText(readText(event)) }
  const caption = readCaption(event, attachment)
  if (caption !== '' || attachment.kind !== 'file') {
    return { text: toPreviewText(caption) }
  }
  const name = hasFileName(event) ? toPreviewText(attachment.name) : ''
  return name === '' ? { text: '' } : { text: name, isFileName: true }
}

/**
 * A message as the room list shows it. Lighter than `toMessage`: it runs for
 * every room at each change, and reads neither reactions nor quotes.
 */
export function readRoomPreview(
  event: MatrixEvent,
  room: Room,
  userId: string
): RoomPreview {
  const senderId = event.getSender() ?? ''
  const isOwn = senderId === userId
  // Never the body of an event not decrypted: the SDK puts its error there
  const isUnreadable = readUndecryptableReason(event) !== null
  const attachment =
    event.isRedacted() || isUnreadable ? null : readAttachment(event)
  // A poll says its question (D54)
  const poll =
    event.isRedacted() || isUnreadable || !isPollStart(event)
      ? null
      : readPollStart(event.getContent())
  const isSentByMe = isOwn && readSendStatus(event) === 'sent'
  return {
    kind: event.isRedacted()
      ? 'deleted'
      : isUnreadable
        ? 'encrypted'
        : poll
          ? 'poll'
          : attachment?.voice
            ? 'voice'
            : (attachment?.kind ?? 'text'),
    ...previewText(
      event,
      event.isRedacted() || isUnreadable,
      attachment,
      poll?.question
    ),
    ...(!event.isRedacted() &&
    !isUnreadable &&
    event.getContent().msgtype === 'm.emote'
      ? { isEmote: true }
      : {}),
    ...(!event.isRedacted() && !isUnreadable && isCallThreadRoot(event)
      ? { isCallThreadRoot: true }
      : {}),
    senderId,
    ...previewSender(room, event, senderId),
    isOwn,
    sentAt: event.getTs(),
    // Receipts are read only for a message of the user
    tick: isSentByMe
      ? readersOf(room, event, userId).length > 0
        ? 'read'
        : 'sent'
      : null
  }
}

/** The name and picture of the sender of a preview. */
function previewSender(
  room: Room,
  event: MatrixEvent,
  senderId: string
): Pick<RoomPreview, 'senderName' | 'senderAvatarUrl'> {
  const author = authorOf(room, event)
  return {
    senderName: stripBidi(author?.name ?? senderId),
    ...withAvatar(author?.getMxcAvatarUrl())
  }
}

/** The messages of the main timeline, oldest first. */
export function readMessages(
  room: Room,
  userId: string,
  prefs?: ReadonlyMap<string, ThreadPref>,
  isIgnored?: (userId: string) => boolean,
  timeline: readonly MatrixEvent[] = mainEventsOf(room),
  fetched?: (eventId: string) => MatrixEvent | undefined
): Message[] {
  const threads = new Map(
    readThreadSummaries(room, userId, prefs).map(thread => [
      thread.threadId,
      thread
    ])
  )
  // A call that has its line is not missed a second time
  const cover = readCallCover(room, userId, timeline)
  const { lines, cards, missed: missedCalls } = cover
  const events = timeline.filter(
    event =>
      isMessage(event) ||
      missedCalls.has(event) ||
      lines.has(event) ||
      ((isDeletedMessage(event) || isUnsupportedMessage(event)) &&
        isInMainTimeline(event))
  )
  // fetchRoomMessages leaves out the messages of an ignored sender: no reader there
  const lastReaders = lastReadersOf(
    room,
    events.filter(event => !isIgnored?.(event.getSender() ?? '')),
    userId,
    isIgnored,
    timeline
  )
  const lookup = makeReadLookup(room, userId, timeline)
  return events.map(event => {
    const line = lines.get(event) ?? cards.get(event)
    const read = toMessage(
      event,
      room,
      userId,
      threads.get(event.getId() ?? '') ?? null,
      isIgnored,
      lookup,
      fetched
    )
    const message = line ? { ...read, text: '', call: line } : read
    const readers = lastReaders.get(message.id)
    return readers
      ? { ...message, lastReadBy: readers.map(id => toReader(room, id)) }
      : message
  })
}

/** The root of a thread, then its replies, oldest first; null if unknown. */
export function readThreadMessages(
  room: Room,
  threadId: string,
  userId: string,
  isIgnored?: (userId: string) => boolean,
  fetched?: (eventId: string) => MatrixEvent | undefined
): Message[] | null {
  const thread = room.getThread(threadId)
  if (!thread) {
    // A thread about to start: its root alone, the first reply makes it
    const root = room.findEventById(threadId)
    return root
      ? [toMessage(root, room, userId, null, isIgnored, undefined, fetched)]
      : null
  }
  const root = thread.rootEvent ?? room.findEventById(threadId)
  const replies = thread.events.filter(
    event =>
      event.getId() !== threadId &&
      (isShownMessage(event) ||
        isDeletedMessage(event) ||
        isUnsupportedMessage(event))
  )
  const readers = lastThreadReadersOf(room, replies, userId, isIgnored)
  return [...(root ? [root] : []), ...replies].map(event => {
    const message = toMessage(
      event,
      room,
      userId,
      null,
      isIgnored,
      undefined,
      fetched
    )
    const ids = readers.get(message.id)
    return ids
      ? { ...message, lastReadBy: ids.map(id => toReader(room, id)) }
      : message
  })
}

/** The one who left a room where no one else is (or is invited); null otherwise. */
export function readFormerMember(room: Room): RoomMember | null {
  const userId = room.client.getUserId()
  const others = room.getMembers().filter(member => member.userId !== userId)
  if (others.some(member => member.membership !== 'leave')) return null
  return others.find(member => member.name !== '') ?? null
}

/**
 * The name of the room. A room without a name whose other members all left
 * keeps that of the one who left (the SDK says « Empty room (was …) », in
 * English only); `fallback` is the name otherwise.
 */
export function readRoomName(room: Room, fallback: string): string {
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  if (typeof name === 'string' && name !== '') return fallback
  const former = readFormerMember(room)
  return former ? stripBidi(former.name) : withMemberNames(room, fallback)
}

/**
 * A name built from heroes without a displayname holds Matrix ids: each one
 * the room knows as a member is shown by the member's name instead.
 */
function withMemberNames(room: Room, name: string): string {
  if (!name.includes('@')) return name
  return name
    .split(', ')
    .map(part => {
      const member = part.startsWith('@') ? room.getMember(part) : null
      return member?.name ? stripBidi(member.name) : part
    })
    .join(', ')
}

/** The room that replaces this one (`m.room.tombstone`), null if it was not upgraded. */
export function readReplacementRoom(room: Room): string | null {
  const replacement: unknown = liveState(room)
    ?.getStateEvents('m.room.tombstone', '')
    ?.getContent().replacement_room
  return typeof replacement === 'string' && replacement.startsWith('!')
    ? replacement
    : null
}

/**
 * The room this one continues (`predecessor` of `m.room.create`), null for a
 * room that was not created by an upgrade.
 */
export function readPredecessorRoom(room: Room): string | null {
  const predecessor: unknown = liveState(room)
    ?.getStateEvents('m.room.create', '')
    ?.getContent().predecessor
  const roomId = isRecord(predecessor) ? predecessor.room_id : null
  return typeof roomId === 'string' && roomId.startsWith('!') ? roomId : null
}

/**
 * The picture of the room; a room without its own and without a name (a
 * conversation with one person) shows the picture of that person.
 */
export function readRoomAvatar(room: Room): string | null {
  const own = room.getMxcAvatarUrl()
  if (own) return own
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  if (typeof name === 'string' && name !== '') return null
  // Not that of an assistant brought in: the person the conversation is with
  const people = peopleOfRoom(room)
  const member =
    people?.length === 1 ? people[0] : room.getAvatarFallbackMember()
  return member?.getMxcAvatarUrl() ?? null
}

/** The servers a link by the room id joins through. */
function shareViaOf(room: Room): string[] {
  const domain = room.client.getDomain()
  return domain ? [domain] : []
}

export function readRoomInfo(
  room: Room,
  notificationLevel: NotificationLevel
): RoomInfo {
  const topic: unknown = liveState(room)
    ?.getStateEvents('m.room.topic', '')
    ?.getContent().topic
  const alias = room.getCanonicalAlias()
  return {
    roomId: room.roomId,
    name: readRoomName(room, room.name),
    avatarUrl: readRoomAvatar(room),
    memberCount: Math.max(
      0,
      room.getJoinedMemberCount() - (spaceBridgeOf(room) === null ? 0 : 1)
    ),
    description: typeof topic === 'string' && topic !== '' ? topic : null,
    // The alias the bridge of Twake Space gives is no link to share (D162)
    shareAlias: isSpaceManaged(alias) ? null : alias,
    // ponytail: the own server alone; the routing appendix of the spec
    // names up to three, worth it once links cross servers often (D749)
    shareVia: shareViaOf(room),
    ...(room.getJoinRule() === JoinRule.Invite ? { isInviteOnly: true } : {}),
    notificationLevel,
    replacedBy: readReplacementRoom(room),
    predecessor: readPredecessorRoom(room),
    assistantConsent: readAssistantConsent(room),
    ...(hasPinnedIds(room) ? { hasPins: true } : {})
  }
}

/** The `m.room.pinned_events` state lists a pin (as `MatrixPins` reads it). */
function hasPinnedIds(room: Room): boolean {
  return (
    readPinnedIds(
      liveState(room)
        ?.getStateEvents(EventType.RoomPinnedEvents, '')
        ?.getContent()
    ).length > 0
  )
}
