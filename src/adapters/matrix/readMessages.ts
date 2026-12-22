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

const UNSUPPORTED_TYPES = new Set(['m.sticker', 'm.call.invite'])
const LEGACY_CALL_INVITE = 'm.call.invite'

function isUnsupportedMessage(event: MatrixEvent): boolean {
  return UNSUPPORTED_TYPES.has(event.getType()) && !event.isRedacted()
}

function isDeletedMessage(event: MatrixEvent): boolean {
  const type = event.getType()
  return (
    event.isRedacted() &&
    (type === 'm.room.message' || type === 'm.room.encrypted')
  )
}

function stripReplyFallback(body: string): string {
  const lines = body.split('\n')
  const quoted = lines.findIndex(line => !line.startsWith('>'))
  return quoted > 0 && lines[quoted] === ''
    ? lines.slice(quoted + 1).join('\n')
    : body
}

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

export function toForwardedContent(
  content: Record<string, unknown>
): Record<string, unknown> {
  return { ...toCopiedContent(content), [FORWARDED_KEY]: {} }
}

export function readPinnedIds(content: unknown): string[] {
  const pinned = isRecord(content) ? content.pinned : null
  return Array.isArray(pinned)
    ? pinned.filter((id): id is string => typeof id === 'string')
    : []
}

export function readVersionText(content: unknown): string {
  const body =
    isRecord(content) && typeof content.body === 'string' ? content.body : ''
  return stripReplyFallback(body)
}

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
        : readText(quoted) || (readAttachment(quoted)?.name ?? '')
  }
}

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
          reaction.status !== EventStatus.NOT_SENT &&
          !isBeingRedacted(reaction.getId() ?? '')
      )
    )
    groups.set(bareEmoji(key), group)
  }
  return [...groups.values()]
}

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

function readUndecryptableReason(
  event: MatrixEvent
): UndecryptableReason | null {
  if (event.isRedacted()) return null
  if (!event.isDecryptionFailure()) {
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

function readSendStatus(event: MatrixEvent): Message['sendStatus'] {
  if (!event.status || event.status === EventStatus.SENT) return 'sent'
  return event.status === EventStatus.NOT_SENT ? 'failed' : 'sending'
}

function readNotice(
  event: MatrixEvent,
  undecryptable: UndecryptableReason | null
): Message['notice'] {
  if (event.isRedacted()) return 'deleted'
  if (undecryptable) return null
  if (event.getType() === LEGACY_CALL_INVITE) return 'legacyCall'
  if (RING_EVENT_TYPES.has(event.getType()))
    return isQuietCall(event) ? null : 'missedCall'
  if (readCallEvent(event)) return null
  if (isPollStart(event))
    return readPollStart(event.getContent()) ? null : 'unsupported'
  if (event.getType() !== 'm.room.message') return 'unsupported'
  const content = event.getContent()
  const { body, msgtype } = content
  if (readAttachment(event) && hasMediaFile(content)) return null
  return typeof body === 'string' && body !== '' && typeof msgtype === 'string'
    ? null
    : 'unsupported'
}

function readLocation(event: MatrixEvent): Location | null {
  const content = event.getContent()
  if (content.msgtype !== 'm.location') return null
  const unstable: unknown = content[LOCATION_KEY]
  return parseGeoUri(
    content.geo_uri ?? (isRecord(unstable) ? unstable.uri : undefined)
  )
}

function readMeeting(event: MatrixEvent): AnnouncedMeeting | null {
  const content = event.getContent()
  return content.msgtype === 'm.text'
    ? readMeetingContent(content[MEETING_KEY])
    : null
}

export function toMessage(
  event: MatrixEvent,
  room: Room,
  userId: string,
  thread: ThreadSummary | null,
  isIgnored: (userId: string) => boolean = id =>
    room.client.getIgnoredUsers().includes(id),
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

export function findLastReactionToMe(
  room: Room,
  userId: string,
  after: MatrixEvent | undefined,
  isIgnored: (userId: string) => boolean = () => false
): RoomReaction | null {
  const events = room.getLiveTimeline().getEvents()
  const from = after ? events.indexOf(after) : -1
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

export function hasHistoryBeyond(timeline: EventTimeline): boolean {
  if (timeline.getEvents().some(event => event.getType() === 'm.room.create'))
    return false
  return (timeline.getPaginationToken(Direction.Backward) ?? null) !== null
}

export const MESSAGE_TYPES = [
  EventType.RoomMessage,
  EventType.RoomMessageEncrypted,
  ...START_TYPES
]
const BEYOND_SYNC_PAGE = 10

export const fetchLastMessage = (
  client: MatrixClient,
  roomId: string
): Promise<MatrixEvent | undefined> =>
  fetchEdgeMessage(client, roomId, Direction.Backward)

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

function hasFileName(event: MatrixEvent): boolean {
  const { filename, body } = event.getContent()
  return (
    typeof filename === 'string' || (typeof body === 'string' && body !== '')
  )
}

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

export function readRoomPreview(
  event: MatrixEvent,
  room: Room,
  userId: string
): RoomPreview {
  const senderId = event.getSender() ?? ''
  const isOwn = senderId === userId
  const isUnreadable = readUndecryptableReason(event) !== null
  const attachment =
    event.isRedacted() || isUnreadable ? null : readAttachment(event)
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
    tick: isSentByMe
      ? readersOf(room, event, userId).length > 0
        ? 'read'
        : 'sent'
      : null
  }
}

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

export function readThreadMessages(
  room: Room,
  threadId: string,
  userId: string,
  isIgnored?: (userId: string) => boolean,
  fetched?: (eventId: string) => MatrixEvent | undefined
): Message[] | null {
  const thread = room.getThread(threadId)
  if (!thread) {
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

export function readFormerMember(room: Room): RoomMember | null {
  const userId = room.client.getUserId()
  const others = room.getMembers().filter(member => member.userId !== userId)
  if (others.some(member => member.membership !== 'leave')) return null
  return others.find(member => member.name !== '') ?? null
}

export function readRoomName(room: Room, fallback: string): string {
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  if (typeof name === 'string' && name !== '') return fallback
  const former = readFormerMember(room)
  return former ? stripBidi(former.name) : withMemberNames(room, fallback)
}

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

export function readReplacementRoom(room: Room): string | null {
  const replacement: unknown = liveState(room)
    ?.getStateEvents('m.room.tombstone', '')
    ?.getContent().replacement_room
  return typeof replacement === 'string' && replacement.startsWith('!')
    ? replacement
    : null
}

export function readPredecessorRoom(room: Room): string | null {
  const predecessor: unknown = liveState(room)
    ?.getStateEvents('m.room.create', '')
    ?.getContent().predecessor
  const roomId = isRecord(predecessor) ? predecessor.room_id : null
  return typeof roomId === 'string' && roomId.startsWith('!') ? roomId : null
}

export function readRoomAvatar(room: Room): string | null {
  const own = room.getMxcAvatarUrl()
  if (own) return own
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  if (typeof name === 'string' && name !== '') return null
  const people = peopleOfRoom(room)
  const member =
    people?.length === 1 ? people[0] : room.getAvatarFallbackMember()
  return member?.getMxcAvatarUrl() ?? null
}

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
    shareAlias: isSpaceManaged(alias) ? null : alias,
    shareVia: shareViaOf(room),
    ...(room.getJoinRule() === JoinRule.Invite ? { isInviteOnly: true } : {}),
    notificationLevel,
    replacedBy: readReplacementRoom(room),
    predecessor: readPredecessorRoom(room),
    assistantConsent: readAssistantConsent(room),
    ...(hasPinnedIds(room) ? { hasPins: true } : {})
  }
}

function hasPinnedIds(room: Room): boolean {
  return (
    readPinnedIds(
      liveState(room)
        ?.getStateEvents(EventType.RoomPinnedEvents, '')
        ?.getContent()
    ).length > 0
  )
}
