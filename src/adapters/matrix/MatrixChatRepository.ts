import {
  ClientEvent,
  ThreadEvent,
  EventStatus,
  EventType,
  KnownMembership,
  MatrixEventEvent,
  MsgType,
  ConditionKind,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type PushRuleAction,
  RelationType,
  ReceiptType,
  Direction,
  EventTimeline,
  type MatrixClient,
  MatrixError,
  MatrixEvent,
  type Room as ClientRoom,
  RoomEvent,
  RoomMemberEvent,
  RoomStateEvent,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import {
  type SlidingSync,
  SlidingSyncState
} from 'matrix-js-sdk/lib/sliding-sync'

import {
  type ChatRepository,
  type AttachmentContentResult,
  type FetchOlderMessagesError,
  type LinkPreview,
  type MediaContent,
  type RoomListItem,
  type SyncState,
  type SendAttachmentError,
  type SaveReadReceiptsError,
  type SaveRedactionError,
  type SaveRoomMuteError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  type ActivityMention,
  type ActivityReaction,
  type ActivityThread
} from '@/domain/activity'
import { type AttachmentUpload, type UploadProgress } from '@/domain/attachment'
import { type BotCommand } from '@/domain/botCommand'
import { type Mention, type RoomMember } from '@/domain/mention'
import {
  type Message,
  type MessageReader,
  type MessageVersion,
  type RoomInfo,
  type RoomPins
} from '@/domain/message'
import {
  type IncomingNotice,
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import {
  type ReceiptTarget,
  type RoomFlags,
  type RoomReadState,
  type RoomTag,
  MAIN_TIMELINE
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import {
  readSavedRefs,
  type SavedMessage,
  type SavedRef,
  withSaved
} from '@/domain/savedMessages'
import { toIndexedMessage } from '@/domain/search'
import { type ThreadResolution, type ThreadSummary } from '@/domain/thread'
import {
  readThreadPrefs,
  resolveThreadFollow,
  withThreadPref,
  type ThreadFollow,
  type ThreadPref,
  type ThreadPrefEntry
} from '@/domain/threadFollow'

import {
  buildCommandContent,
  isBotMember,
  readRoomBotCommands
} from './botCommands'
import { isShownMessage } from './isShownMessage'
import { readLinkPreview } from './linkPreview'
import { downloadAttachment, sendAttachment } from './matrixAttachments'
import { buildTextContent } from './mentionContent'
import {
  getParentSpaceIds,
  getSpaceRooms,
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { isMention, readMainState } from './readMainState'
import {
  findLastMessage,
  readMessages,
  readPinnedIds,
  readRoomInfo,
  readRoomPreview,
  readThreadMessages,
  readVersionText,
  toForwardedContent,
  toMessage
} from './readMessages'
import { readThreadStates } from './readThreadStates'
import { readThreadSummaries } from './readThreadSummaries'
import {
  DIRECT_RULES,
  GROUP_RULES,
  MARKED_UNREAD_TYPES,
  MATRIX_TAGS,
  readNotificationLevel,
  readNotificationSettings,
  readRoomTag
} from './roomFlags'
import { readResolvedThreadIds, THREAD_RESOLVED } from './threadResolved'

/** How old a live message may be and still be news (clock skew). */
/** Whether the receipts of the user are private (`enabled`, D55). */
const PRIVATE_RECEIPTS_TYPE = 'app.twake.chat.private_receipts'
/** The messages the user saved, ids only (`messages`, D59). */
const SAVED_MESSAGES_TYPE = 'app.twake.chat.saved_messages'
/** What the user chose for threads: follow, unfollow, mute (D60). */
const THREAD_PREFS_TYPE = 'app.twake.chat.thread_prefs'
const INCOMING_GRACE_MS = 10_000
const HISTORY_PAGE_SIZE = 30
// How long a message sent just after a reload waits for its room to sync
const ROOM_SYNC_WAIT_MS = 10_000
/** The list of `startSlidingSync`, widened by this many rooms at a time. */
export const ROOM_LIST = 'all'
const ROOM_LIST_STEP = 100

/**
 * Chat data read from a Simplified Sliding Sync connection of matrix-js-sdk.
 * It only listens: starting the client and the sync belongs to the
 * composition root.
 */
export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()
  readonly #slidingSync: SlidingSync
  #syncState: SyncState = 'initial'
  readonly #listeners = new Set<() => void>()
  /** By room, then by thread (`main` included): the receipts this device sent. */
  readonly #readMarks = new Map<string, Map<string, string>>()
  #isNotifyScheduled = false
  /**
   * Local id → server id of the messages sent from here: the screen may act
   * on a message with the id it had before the server confirmed it.
   */
  // ponytail: grows by one entry per message sent in the session
  readonly #serverIds = new Map<string, string>()

  constructor(
    client: MatrixClient,
    slidingSync: SlidingSync,
    /** Fed with every message read here: encrypted rooms are searched there. */
    searchIndex?: SearchIndex
  ) {
    this.#client = client
    this.#slidingSync = slidingSync
    if (searchIndex) this.#feed(searchIndex)
    slidingSync.on(SlidingSyncEvent.Lifecycle, state => {
      if (
        state === SlidingSyncState.Complete &&
        this.#syncState === 'initial'
      ) {
        this.#syncState = 'ready'
        this.#scheduleNotify()
      }
    })
    // What the client holds changes outside the sliding sync room data too:
    // timelines (thread replies too), receipts, redactions, and a message
    // sent from here getting its server id
    const notify = (): void => {
      this.#scheduleNotify()
    }
    client.on(RoomEvent.Timeline, notify)
    // A message read late, once its key came from the backup or a device
    client.on(MatrixEventEvent.Decrypted, notify)
    client.on(RoomEvent.Receipt, notify)
    client.on(RoomEvent.Redaction, notify)
    // A thread marked resolved by someone else (D56)
    client.on(RoomStateEvent.Events, notify)
    // Push rules (mute) and room account data (marked unread)
    client.on(ClientEvent.AccountData, notify)
    client.on(RoomEvent.AccountData, notify)
    client.on(RoomMemberEvent.Typing, notify)
    // Trust moves with the sync too: a device signed elsewhere, a new device
    client.on(CryptoEvent.UserTrustStatusChanged, notify)
    client.on(CryptoEvent.DevicesUpdated, notify)
    client.on(RoomEvent.LocalEchoUpdated, (event, _room, oldEventId) => {
      const eventId = event.getId()
      if (oldEventId && eventId && oldEventId !== eventId) {
        this.#serverIds.set(oldEventId, eventId)
      }
      this.#scheduleNotify()
    })
    slidingSync.on(SlidingSyncEvent.RoomData, (roomId, roomData) => {
      this.#snapshots.set(
        roomId,
        normalizeSlidingSyncRoom(roomId, roomData, this.#snapshots.get(roomId))
      )
      this.#scheduleNotify()
    })
  }

  #feed(searchIndex: SearchIndex): void {
    const client = this.#client
    const index = (event: MatrixEvent): void => {
      const room = client.getRoom(event.getRoomId())
      const userId = client.getUserId()
      if (!room || !userId) return
      // An edit changes the text of the message it replaces
      const target = event.isRelation(RelationType.Replace)
        ? room.findEventById(event.relationEventId ?? '')
        : event
      if (
        !target ||
        !isShownMessage(target) ||
        target.shouldAttemptDecryption() ||
        target.isBeingDecrypted() ||
        target.isDecryptionFailure()
      ) {
        return
      }
      const entry = toIndexedMessage(
        room.roomId,
        toMessage(target, room, userId, null)
      )
      if (entry) searchIndex.saveEntries([entry]).catch(() => undefined)
    }
    client.on(RoomEvent.Timeline, index)
    // An encrypted message is indexed once readable
    client.on(MatrixEventEvent.Decrypted, index)
    // An edit is applied to its message after it arrives
    client.on(MatrixEventEvent.Replaced, index)
    client.on(RoomEvent.Redaction, event => {
      const redacted: unknown =
        event.event.redacts ?? event.getContent().redacts
      if (typeof redacted === 'string') {
        searchIndex.deleteEntry(redacted).catch(() => undefined)
      }
    })
  }

  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void {
    const userId = this.#client.getUserId() ?? ''
    // The first sync brings history as live events: older than the start
    // (with a margin for clocks), a message is not news
    const startedAt = Date.now() - INCOMING_GRACE_MS
    const onTimeline = (
      event: MatrixEvent,
      room: ClientRoom | undefined,
      toStartOfTimeline: boolean | undefined
    ): void => {
      if (!room || toStartOfTimeline || event.getTs() < startedAt) return
      const deliver = (): void => {
        if (!isShownMessage(event) || event.status !== null) return
        const senderId = event.getSender() ?? ''
        const body: unknown = event.getContent().body
        listener({
          roomId: room.roomId,
          roomName: room.name,
          messageId: event.getId() ?? '',
          senderName: event.sender?.name ?? senderId,
          text:
            event.isDecryptionFailure() || typeof body !== 'string' ? '' : body,
          isOwn: senderId === userId,
          isDirect: this.#directRoomIds().has(room.roomId),
          isMention: isMention(event, userId)
        })
      }
      if (event.isBeingDecrypted() || event.shouldAttemptDecryption()) {
        event.once(MatrixEventEvent.Decrypted, deliver)
      } else {
        deliver()
      }
    }
    this.#client.on(RoomEvent.Timeline, onTimeline)
    return () => {
      this.#client.off(RoomEvent.Timeline, onTimeline)
    }
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** One notification for a burst of events: listeners refetch once. */
  #scheduleNotify(): void {
    if (this.#isNotifyScheduled) return
    this.#isNotifyScheduled = true
    queueMicrotask(() => {
      this.#isNotifyScheduled = false
      this.#listeners.forEach(listener => {
        listener()
      })
    })
  }

  readonly #threadWatched = new WeakSet<ClientRoom>()

  /**
   * The threads of a room, watched once a thread is shown or answered: one
   * born from a first reply fills in after it, its events loaded without a
   * timeline event (the client does not pass thread events on).
   */
  #watchThreads(room: ClientRoom): void {
    if (this.#threadWatched.has(room)) return
    this.#threadWatched.add(room)
    room.on(ThreadEvent.Update, () => {
      this.#scheduleNotify()
    })
  }

  fetchRoomMessages(roomId: string): Promise<readonly Message[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return Promise.resolve([])
    this.#decryptShown(room.getLiveTimeline().getEvents())
    return Promise.resolve(
      readMessages(room, userId, this.#threadPrefs(roomId)).filter(
        message => !this.#isIgnored(message.senderId)
      )
    )
  }

  /**
   * With sliding sync the SDK decrypts only the last event of a room and
   * those past the read receipt: what the screen shows is asked for here,
   * and `Decrypted` notifies the screen when a message can be read.
   */
  #decryptShown(events: readonly MatrixEvent[]): void {
    for (const event of events) {
      if (event.shouldAttemptDecryption()) {
        void this.#client.decryptEventIfNeeded(event)
      }
    }
  }

  fetchHasOlderMessages(roomId: string): Promise<boolean> {
    const timeline = this.#client.getRoom(roomId)?.getLiveTimeline()
    return Promise.resolve(
      timeline?.getPaginationToken(Direction.Backward) !== null &&
        timeline?.getPaginationToken(Direction.Backward) !== undefined
    )
  }

  async saveOlderMessages(
    roomId: string
  ): Promise<Result<FetchOlderMessagesError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      await this.#client.paginateEventTimeline(room.getLiveTimeline(), {
        backwards: true,
        limit: HISTORY_PAGE_SIZE
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /** The push rules of the user, as sliding sync brings them. */
  #pushRules(): unknown {
    return this.#client.getAccountData(EventType.PushRules)?.getContent()
  }

  /**
   * Writes the rules of the level through the push rules API: the client
   * never loads them (loaded at start, they broke device verification,
   * DECISION.md); the new rules come back with the sync.
   */
  async saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<SaveRoomMuteError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    const remove = (kind: PushRuleKind): Promise<unknown> =>
      // Absent: nothing to remove
      this.#client.deletePushRule('global', kind, roomId).catch(() => undefined)
    try {
      await remove(PushRuleKind.Override)
      await remove(PushRuleKind.RoomSpecific)
      if (level === 'none') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.Override,
          roomId,
          {
            actions: [],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'room_id',
                pattern: roomId
              }
            ]
          }
        )
      }
      if (level === 'mentions') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.RoomSpecific,
          roomId,
          { actions: [] }
        )
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  fetchNotificationSettings(): Promise<NotificationSettings> {
    return Promise.resolve(readNotificationSettings(this.#pushRules()))
  }

  async saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<SaveRoomMuteError>> {
    const actionsFor = (level: 'all' | 'mentions'): PushRuleAction[] =>
      level === 'all'
        ? [
            PushRuleActionName.Notify,
            { set_tweak: TweakName.Sound, value: 'default' }
          ]
        : []
    try {
      for (const ruleId of DIRECT_RULES) {
        await this.#client.setPushRuleActions(
          'global',
          PushRuleKind.Underride,
          ruleId,
          actionsFor(settings.directMessages)
        )
      }
      for (const ruleId of GROUP_RULES) {
        await this.#client.setPushRuleActions(
          'global',
          PushRuleKind.Underride,
          ruleId,
          actionsFor(settings.groups)
        )
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  #maxUploadSize: Promise<number | null> | null = null

  fetchMaxUploadSize(): Promise<number | null> {
    // Asked once per session: the limit of a homeserver does not move
    this.#maxUploadSize ??= this.#client
      .getMediaConfig(true)
      .then(config => config['m.upload.size'] ?? null)
      .catch(() => {
        this.#maxUploadSize = null
        return null
      })
    return this.#maxUploadSize
  }

  /**
   * The room, once sync has it with its state. Just after a reload the
   * screen shows it from the cache before sync brings it: what is sent then
   * waits for it a few seconds instead of failing.
   */
  async #roomWhenSynced(roomId: string): Promise<ClientRoom | null> {
    const isReady = (room: ClientRoom | null): room is ClientRoom =>
      room !== null &&
      (room.hasEncryptionStateEvent() || this.#isStateLoaded(room))
    for (let waited = 0; waited < ROOM_SYNC_WAIT_MS; waited += 250) {
      const room = this.#client.getRoom(roomId)
      if (isReady(room)) return room
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    return this.#client.getRoom(roomId)
  }

  async saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<Result<SendAttachmentError>> {
    const room = await this.#roomWhenSynced(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      await sendAttachment(
        this.#client,
        roomId,
        file,
        room.hasEncryptionStateEvent(),
        threadId,
        onProgress
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  async fetchAttachmentContent(
    roomId: string,
    messageId: string
  ): Promise<AttachmentContentResult> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (!event) return { ok: false, error: 'not_found' }
    try {
      const data = await downloadAttachment(this.#client, event)
      return data ? { ok: true, data } : { ok: false, error: 'not_found' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  fetchRoomInfo(roomId: string): Promise<RoomInfo | null> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(
      room
        ? readRoomInfo(room, readNotificationLevel(this.#pushRules(), roomId))
        : null
    )
  }

  #isStateLoaded(room: ClientRoom): boolean {
    const create = room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.create', '')
    return create !== null && create !== undefined
  }

  /** Sends an event once the room can tell whether it is encrypted. */
  async #send(
    roomId: string,
    send: () => Promise<unknown>
  ): Promise<Result<SendMessageError>> {
    const room = await this.#roomWhenSynced(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    // A room appears before its state: sending now would go out in clear text
    // in a room that turns out to be encrypted
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      await send()
    } catch (error) {
      // Sending it again would fail the same way
      return {
        ok: false,
        error:
          error instanceof MatrixError && error.errcode === 'M_TOO_LARGE'
            ? 'too_large'
            : 'request_failed'
      }
    }
    return { ok: true }
  }

  saveMessage(
    roomId: string,
    text: string,
    replyToId: string | null,
    mentions: readonly Mention[],
    command: BotCommand | null = null,
    isEmote = false
  ): Promise<Result<SendMessageError>> {
    return this.#send(roomId, () =>
      this.#client.sendMessage(roomId, {
        ...buildTextContent(text, mentions, isEmote),
        ...(command ? buildCommandContent(text, command) : {}),
        // No fallback quote in the body: removed from the spec in v1.13
        ...(replyToId
          ? { 'm.relates_to': { 'm.in_reply_to': { event_id: replyToId } } }
          : {})
      } as never)
    )
  }

  async fetchRoomMembers(roomId: string): Promise<readonly RoomMember[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    // Sliding sync loads members lazily: the list needs the full one
    await room.loadMembersIfNeeded().catch(() => undefined)
    return room.getJoinedMembers().map(member => ({
      userId: member.userId,
      name: member.name,
      avatarUrl: member.getMxcAvatarUrl() ?? null,
      isBot: isBotMember(room, member.userId)
    }))
  }

  /**
   * The server id of a message: a message just sent from here has a local id
   * until the server confirms it, and a relation to that id would fail.
   */
  #sentEventId(roomId: string, eventId: string): Promise<string> {
    const serverId = this.#serverIds.get(eventId)
    if (serverId) return Promise.resolve(serverId)
    const event = this.#client.getRoom(roomId)?.findEventById(eventId)
    if (!event) return Promise.resolve(eventId)
    // Sent: the server id is already there
    if (!event.status || event.status === EventStatus.SENT) {
      return Promise.resolve(event.getId() ?? eventId)
    }
    return new Promise((resolve, reject) => {
      event.once(MatrixEventEvent.LocalEventIdReplaced, () => {
        resolve(event.getId() ?? eventId)
      })
      event.on(MatrixEventEvent.Status, (_event, status) => {
        if (
          status === EventStatus.NOT_SENT ||
          status === EventStatus.CANCELLED
        ) {
          reject(new Error('The message was not sent'))
        }
      })
    })
  }

  /** A message of this session that the server refused or never got. */
  #failedEvent(
    roomId: string,
    messageId: string
  ): { room: ClientRoom; event: MatrixEvent } | null {
    const room = this.#client.getRoom(roomId)
    const event = room?.findEventById(messageId)
    return room && event?.status === EventStatus.NOT_SENT
      ? { room, event }
      : null
  }

  async saveResend(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    const failed = this.#failedEvent(roomId, messageId)
    if (!failed) return { ok: false, error: 'room_not_found' }
    try {
      await this.#client.resendEvent(failed.event, failed.room)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  saveDiscard(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    const failed = this.#failedEvent(roomId, messageId)
    if (!failed) return Promise.resolve({ ok: false, error: 'room_not_found' })
    this.#client.cancelPendingEvent(failed.event)
    this.#scheduleNotify()
    return Promise.resolve({ ok: true })
  }

  fetchTypingNames(roomId: string): Promise<readonly string[]> {
    const userId = this.#client.getUserId()
    const members = this.#client.getRoom(roomId)?.getMembers() ?? []
    return Promise.resolve(
      members
        .filter(member => member.typing && member.userId !== userId)
        .map(member => member.name)
    )
  }

  async saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void> {
    try {
      await this.#client.sendTyping(roomId, isTyping, timeoutMs)
    } catch {
      // A lost notice only hides « is typing » for a few seconds
    }
  }

  saveEdit(
    roomId: string,
    messageId: string,
    text: string
  ): Promise<Result<SendMessageError>> {
    // The correction is formatted as a new message is (Markdown)
    const { 'm.mentions': _mentions, ...corrected } = buildTextContent(text, [])
    return this.#send(roomId, async () =>
      this.#client.sendMessage(roomId, {
        msgtype: MsgType.Text,
        // What clients without edits show
        body: `* ${text}`,
        'm.new_content': corrected as { msgtype: MsgType.Text; body: string },
        'm.relates_to': {
          rel_type: RelationType.Replace,
          event_id: await this.#sentEventId(roomId, messageId)
        }
      })
    )
  }

  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>> {
    return this.#send(roomId, async () =>
      this.#client.sendEvent(roomId, EventType.Reaction, {
        'm.relates_to': {
          rel_type: RelationType.Annotation,
          event_id: await this.#sentEventId(roomId, messageId),
          key
        }
      })
    )
  }

  async saveRedaction(
    roomId: string,
    eventId: string
  ): Promise<Result<SaveRedactionError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      await this.#client.redactEvent(
        roomId,
        await this.#sentEventId(roomId, eventId)
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /** The list chosen here, shown before the sync brings it back. */
  #ignored: readonly string[] | null = null

  fetchIgnoredUsers(): Promise<readonly string[]> {
    const synced = this.#client.getIgnoredUsers()
    if (
      this.#ignored &&
      this.#ignored.length === synced.length &&
      this.#ignored.every(id => synced.includes(id))
    ) {
      this.#ignored = null
    }
    return Promise.resolve(this.#ignored ?? synced)
  }

  #isIgnored(userId: string): boolean {
    return (this.#ignored ?? this.#client.getIgnoredUsers()).includes(userId)
  }

  async saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    const others = (await this.fetchIgnoredUsers()).filter(id => id !== userId)
    const next = isIgnored ? [...others, userId] : others
    try {
      // The server stops sending their events; those held are hidden here
      await this.#client.setIgnoredUsers(next)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#ignored = next
    this.#scheduleNotify()
    return { ok: true }
  }

  async saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<SaveRedactionError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      // -100: the most offensive score; the spec keeps it for older servers
      await this.#client.reportEvent(
        roomId,
        await this.#sentEventId(roomId, messageId),
        -100,
        reason
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>> {
    const event = this.#client.getRoom(fromRoomId)?.findEventById(messageId)
    if (!event) return Promise.resolve({ ok: false, error: 'room_not_found' })
    return this.#send(toRoomId, () =>
      this.#client.sendMessage(
        toRoomId,
        // Any content of a message goes as it came
        toForwardedContent(event.getContent()) as never
      )
    )
  }

  /** Pinned or quoted events out of the timeline, fetched once. */
  readonly #fetchedEvents = new Map<string, MatrixEvent>()

  async #findEvent(
    room: ClientRoom,
    eventId: string
  ): Promise<MatrixEvent | null> {
    const held = room.findEventById(eventId) ?? this.#fetchedEvents.get(eventId)
    if (held) return held
    try {
      const event = this.#client.getEventMapper()(
        await this.#client.fetchRoomEvent(room.roomId, eventId)
      )
      await this.#client.decryptEventIfNeeded(event)
      this.#fetchedEvents.set(eventId, event)
      return event
    } catch {
      return null
    }
  }

  /** The pins written here, until the sync brings the same list back. */
  readonly #pins = new Map<string, readonly string[]>()

  #pinnedIds(room: ClientRoom): readonly string[] {
    const synced = readPinnedIds(
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.getStateEvents(EventType.RoomPinnedEvents, '')
        ?.getContent()
    )
    const chosen = this.#pins.get(room.roomId)
    if (chosen?.join() === synced.join()) this.#pins.delete(room.roomId)
    return chosen ?? synced
  }

  async fetchPins(roomId: string): Promise<RoomPins> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return { messages: [], canChange: false }
    const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
    const ids = this.#pinnedIds(room)
    // The last pinned is the last of the list (as Element writes it)
    const events = await Promise.all(
      ids.toReversed().map(id => this.#findEvent(room, id))
    )
    return {
      messages: events
        .filter(
          (event): event is MatrixEvent => event !== null && !event.isRedacted()
        )
        .map(event => toMessage(event, room, userId, null)),
      canChange:
        state?.maySendStateEvent(EventType.RoomPinnedEvents, userId) ?? false
    }
  }

  async savePinned(
    roomId: string,
    messageId: string,
    isPinned: boolean
  ): Promise<Result<SaveRedactionError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      const id = await this.#sentEventId(roomId, messageId)
      // Two pins in a row: the second starts from the first, not from a
      // state the sync has not brought back yet
      const others = this.#pinnedIds(room).filter(pinned => pinned !== id)
      const pinned = isPinned ? [...others, id] : others
      await this.#client.sendStateEvent(
        roomId,
        EventType.RoomPinnedEvents,
        { pinned },
        ''
      )
      this.#pins.set(roomId, pinned)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#scheduleNotify()
    return { ok: true }
  }

  fetchThreadResolution(
    roomId: string,
    threadId: string
  ): Promise<ThreadResolution> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) {
      return Promise.resolve({ isResolved: false, canChange: false })
    }
    const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
    return Promise.resolve({
      isResolved: readResolvedThreadIds(room).has(threadId),
      canChange: state?.maySendStateEvent(THREAD_RESOLVED, userId) ?? false
    })
  }

  async saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<SaveRedactionError>> {
    try {
      // A state event is never encrypted: only the id of the root leaks
      await this.#client.sendStateEvent(
        roomId,
        THREAD_RESOLVED as never,
        { resolved: isResolved } as never,
        threadId
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#scheduleNotify()
    return { ok: true }
  }

  async fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (!event) return []
    const original: MessageVersion = {
      text: readVersionText(event.getOriginalContent()),
      sentAt: event.getTs()
    }
    let edits: readonly MatrixEvent[]
    try {
      edits = (
        await this.#client.relations(
          roomId,
          messageId,
          RelationType.Replace,
          null
        )
      ).events
    } catch {
      const replacing = event.replacingEvent()
      edits = replacing ? [replacing] : []
    }
    // Only the author can correct a message (spec): others are ignored
    return [
      original,
      ...edits
        .filter(edit => edit.getSender() === event.getSender())
        .toSorted((a, b) => a.getTs() - b.getTs())
        .map(edit => ({
          text: readVersionText(edit.getContent()['m.new_content']),
          sentAt: edit.getTs()
        }))
    ]
  }

  fetchMessageReaders(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]> {
    const room = this.#client.getRoom(roomId)
    const event = room?.findEventById(messageId)
    const userId = this.#client.getUserId()
    if (!room || !event) return Promise.resolve([])
    return Promise.resolve(
      room
        .getUsersReadUpTo(event)
        .filter(id => id !== userId && id !== event.getSender())
        .map(id => ({ userId: id, name: room.getMember(id)?.name ?? id }))
    )
  }

  async fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return null
    this.#watchThreads(room)
    // A thread about to start: made here, as Element does when it opens
    // one, so that the first reply of the user goes in it (the SDK makes a
    // thread from a reply of another, never from its own echo)
    const root = room.getThread(threadId) ? null : room.findEventById(threadId)
    const thread =
      room.getThread(threadId) ??
      (root ? room.createThread(threadId, root, [], true) : undefined)
    // A thread first shown may only hold its last reply: load its history
    if (thread?.liveTimeline.getPaginationToken(Direction.Backward)) {
      await this.#client
        .paginateEventTimeline(thread.liveTimeline, {
          backwards: true,
          limit: HISTORY_PAGE_SIZE
        })
        .catch(() => undefined)
    }
    if (thread) this.#decryptShown(thread.liveTimeline.getEvents())
    return (
      readThreadMessages(room, threadId, userId)?.filter(
        message => !this.#isIgnored(message.senderId)
      ) ?? null
    )
  }

  saveThreadReply(
    roomId: string,
    threadId: string,
    text: string,
    mentions: readonly Mention[],
    command: BotCommand | null = null,
    isEmote = false
  ): Promise<Result<SendMessageError>> {
    // The SDK adds the m.thread relation (with its reply fallback)
    return this.#send(roomId, () =>
      this.#client.sendMessage(roomId, threadId, {
        ...buildTextContent(text, mentions, isEmote),
        ...(command ? buildCommandContent(text, command) : {})
      } as never)
    )
  }

  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? readRoomBotCommands(room) : [])
  }

  async fetchMedia(mxcUrl: string, size: number): Promise<MediaContent | null> {
    // Authenticated media: the access token goes in a header, so an <img>
    // cannot load it by itself
    const url = this.#client.mxcUrlToHttp(
      mxcUrl,
      size,
      size,
      'crop',
      false,
      true,
      true
    )
    if (!url) return null
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${this.#client.getAccessToken() ?? ''}`
        }
      })
      if (!response.ok) return null
      return {
        data: new Uint8Array(await response.arrayBuffer()),
        mimeType: response.headers.get('content-type') ?? 'image/png'
      }
    } catch {
      return null
    }
  }

  async fetchLinkPreview(url: string): Promise<LinkPreview | null> {
    try {
      // The minute as timestamp: the homeserver and the SDK cache by it
      const response = await this.#client.getUrlPreview(
        url,
        Math.floor(Date.now() / 60_000) * 60_000
      )
      return readLinkPreview(response)
    } catch {
      // Previews switched off, site unreachable or refused by the server
      return null
    }
  }

  fetchSyncState(): Promise<SyncState> {
    return Promise.resolve(this.#syncState)
  }

  saveOpenRoom(roomId: string): Promise<void> {
    this.#slidingSync.modifyRoomSubscriptions(new Set([roomId]))
    return Promise.resolve()
  }

  saveMoreRooms(): Promise<boolean> {
    const list = this.#slidingSync.getListData(ROOM_LIST)
    const [, end = 0] =
      this.#slidingSync.getListParams(ROOM_LIST)?.ranges[0] ?? []
    const total = list?.joinedCount ?? 0
    if (end + 1 >= total) return Promise.resolve(false)
    this.#slidingSync.setListRanges(ROOM_LIST, [[0, end + ROOM_LIST_STEP]])
    return Promise.resolve(true)
  }

  fetchRoomList(): Promise<readonly RoomListItem[]> {
    const userId = this.#client.getUserId() ?? ''
    // Read once, not for each room of a large account
    const directRoomIds = this.#directRoomIds()
    return Promise.resolve(
      [...this.#snapshots.entries()]
        // Invitations are listed apart (RoomManagement), left rooms not at all
        .filter(([roomId]) => {
          const membership = this.#client.getRoom(roomId)?.getMyMembership()
          return membership === undefined || membership === 'join'
        })
        .map(([roomId, snapshot]) => {
          const room = this.#client.getRoom(roomId)
          const lastEvent = room ? findLastMessage(room) : undefined
          // The SDK decrypts the last event of a room, which may turn out to
          // be a reaction: the message before it is asked for here
          if (lastEvent) this.#decryptShown([lastEvent])
          return {
            room: {
              ...snapshot.room,
              // m.direct, the account data every Matrix client writes for a DM
              kind: directRoomIds.has(roomId) ? 'direct' : snapshot.room.kind,
              parentSpaceIds: getParentSpaceIds(this.#snapshots, roomId)
            },
            lastActivityAt: room?.getLastActiveTimestamp() ?? 0,
            // The line under the name of the room in the list
            lastMessage:
              room && lastEvent
                ? readRoomPreview(lastEvent, room, userId)
                : null
          }
        })
    )
  }

  #directRoomIds(): Set<string> {
    const content: unknown = this.#client
      .getAccountData(EventType.Direct)
      ?.getContent()
    return new Set(
      typeof content === 'object' && content !== null
        ? Object.values(content)
            .flat()
            .filter((id): id is string => typeof id === 'string')
        : []
    )
  }

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return Promise.resolve(getSpaceRooms(this.#snapshots, spaceId))
  }

  fetchRoomFlags(roomId: string): Promise<RoomFlags> {
    const room = this.#client.getRoom(roomId)
    const marked = MARKED_UNREAD_TYPES.map(type =>
      room?.getAccountData(type)?.getContent()
    ).find(content => content !== undefined)
    const synced = marked?.unread === true
    // What the user just chose wins until the sync brings it back
    const chosen = this.#markedUnread.get(roomId)
    if (chosen === synced) this.#markedUnread.delete(roomId)
    const syncedTag = readRoomTag(
      room?.getAccountData(EventType.Tag)?.getContent()
    )
    const chosenTag = this.#tags.get(roomId)
    if (chosenTag === syncedTag) this.#tags.delete(roomId)
    return Promise.resolve({
      notificationLevel: readNotificationLevel(this.#pushRules(), roomId),
      isMarkedUnread: chosen ?? synced,
      tag: chosenTag === undefined ? syncedTag : chosenTag
    })
  }

  /** The tag chosen here, shown before the sync confirms it. */
  readonly #tags = new Map<string, RoomTag | null>()

  async saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<SaveRoomMuteError>> {
    const wanted = tag === null ? null : MATRIX_TAGS[tag]
    try {
      // A room is in one place of the list: the other tag goes
      for (const name of Object.values(MATRIX_TAGS)) {
        if (name !== wanted) await this.#client.deleteRoomTag(roomId, name)
      }
      if (wanted) await this.#client.setRoomTag(roomId, wanted, {})
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#tags.set(roomId, tag)
    this.#scheduleNotify()
    return { ok: true }
  }

  /** « Mark as unread » chosen here, shown before the sync confirms it. */
  readonly #markedUnread = new Map<string, boolean>()

  async saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<SaveRoomMuteError>> {
    // No need of the room on this device: a row of the cached list, before
    // the sync brought its room, can be marked too
    try {
      await this.#client.setRoomAccountData(roomId, EventType.MarkedUnread, {
        unread: isMarkedUnread
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#markedUnread.set(roomId, isMarkedUnread)
    this.#scheduleNotify()
    return { ok: true }
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    const readState = this.#snapshots.get(roomId)?.readState
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!readState) return Promise.resolve(null)
    return Promise.resolve(
      room && userId
        ? {
            ...readState,
            main: readMainState(
              room,
              userId,
              this.#readMarks.get(roomId)?.get(MAIN_TIMELINE) ?? null
            ),
            threads: readThreadStates(
              room,
              userId,
              this.#readMarks.get(roomId),
              this.#threadPrefs(roomId)
            )
          }
        : readState
    )
  }

  /** What was just saved here, shown before the sync echoes it. */
  #savedHere: SavedRef[] | null = null

  #savedRefs(): SavedRef[] {
    const synced = readSavedRefs(
      this.#client.getAccountData(SAVED_MESSAGES_TYPE as never)?.getContent()
    )
    if (
      this.#savedHere &&
      JSON.stringify(this.#savedHere) === JSON.stringify(synced)
    ) {
      this.#savedHere = null
    }
    return this.#savedHere ?? synced
  }

  /** What was just chosen here, shown before the sync echoes it. */
  #prefsHere: ThreadPrefEntry[] | null = null

  #prefEntries(): ThreadPrefEntry[] {
    const synced = readThreadPrefs(
      this.#client.getAccountData(THREAD_PREFS_TYPE as never)?.getContent()
    )
    if (
      this.#prefsHere &&
      JSON.stringify(this.#prefsHere) === JSON.stringify(synced)
    ) {
      this.#prefsHere = null
    }
    return this.#prefsHere ?? synced
  }

  #threadPrefs(roomId: string): Map<string, ThreadPref> {
    return new Map(
      this.#prefEntries()
        .filter(entry => entry.roomId === roomId)
        .map(entry => [entry.threadId, entry.pref])
    )
  }

  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    const prefs = this.#threadPrefs(roomId)
    const state =
      room && userId
        ? readThreadStates(room, userId, undefined, prefs).find(
            thread => thread.threadId === threadId
          )
        : undefined
    return Promise.resolve(
      // A thread the SDK does not hold yet: the choice, or not followed
      state
        ? {
            isFollowing: state.isParticipating,
            isMuted: state.isMuted ?? false
          }
        : resolveThreadFollow(false, prefs.get(threadId))
    )
  }

  async saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<SaveRedactionError>> {
    const entries = withThreadPref(this.#prefEntries(), roomId, threadId, pref)
    // The mute is a push rule of its own, so that the server and the other
    // clients stay silent too; the rule is the id of the thread root
    const ruleId = `app.twake.chat.thread.${threadId}`
    try {
      await this.#client
        .deletePushRule('global', PushRuleKind.Override, ruleId)
        .catch(() => undefined)
      if (pref === 'mute') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.Override,
          ruleId,
          {
            actions: [],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'room_id',
                pattern: roomId
              },
              {
                kind: ConditionKind.EventPropertyIs,
                key: 'content.m\\.relates_to.rel_type',
                value: 'm.thread'
              },
              {
                kind: ConditionKind.EventPropertyIs,
                key: 'content.m\\.relates_to.event_id',
                value: threadId
              }
            ]
          }
        )
      }
      await this.#client.setAccountData(
        THREAD_PREFS_TYPE as never,
        { threads: entries } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#prefsHere = entries
    this.#scheduleNotify()
    return { ok: true }
  }

  fetchSavedMessages(): Promise<readonly SavedMessage[]> {
    const userId = this.#client.getUserId() ?? ''
    return Promise.resolve(
      this.#savedRefs().map(ref => {
        const room = this.#client.getRoom(ref.roomId)
        const event = room?.findEventById(ref.eventId)
        return {
          ...ref,
          roomName: room?.name ?? '',
          message:
            room && event && isShownMessage(event)
              ? toMessage(event, room, userId, null)
              : null
        }
      })
    )
  }

  async saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<SaveRedactionError>> {
    const refs = withSaved(
      this.#savedRefs(),
      roomId,
      messageId,
      isSaved,
      Date.now()
    )
    try {
      await this.#client.setAccountData(
        SAVED_MESSAGES_TYPE as never,
        { messages: refs } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#savedHere = refs
    this.#scheduleNotify()
    return { ok: true }
  }

  fetchActivity(): Promise<{
    mentions: readonly ActivityMention[]
    threads: readonly ActivityThread[]
    reactions: readonly ActivityReaction[]
  }> {
    const userId = this.#client.getUserId() ?? ''
    const rooms = this.#client
      .getRooms()
      .filter(
        room => room.getMyMembership() === (KnownMembership.Join as string)
      )
    const mentions = rooms.flatMap(room =>
      [
        ...room.getLiveTimeline().getEvents(),
        ...room.getThreads().flatMap(thread => thread.events)
      ]
        .filter(
          event =>
            isShownMessage(event) &&
            event.getSender() !== userId &&
            isMention(event, userId)
        )
        .map(event => ({
          roomId: room.roomId,
          roomName: room.name,
          message: toMessage(event, room, userId, null)
        }))
    )
    const threads = rooms.flatMap(room =>
      readThreadSummaries(room, userId, this.#threadPrefs(room.roomId)).map(
        thread => ({
          roomId: room.roomId,
          roomName: room.name,
          thread
        })
      )
    )
    const reactions = rooms.flatMap(room =>
      [
        ...room.getLiveTimeline().getEvents(),
        ...room.getThreads().flatMap(thread => thread.events)
      ]
        .filter(event => isShownMessage(event) && event.getSender() === userId)
        .flatMap(event =>
          [
            ...(room.relations
              .getChildEventsForEvent(
                event.getId() ?? '',
                RelationType.Annotation,
                EventType.Reaction
              )
              ?.getRelations() ?? [])
          ]
            .filter(
              reaction =>
                reaction.getSender() !== userId && !reaction.isRedacted()
            )
            .map(reaction => {
              const sender = reaction.getSender() ?? ''
              return {
                roomId: room.roomId,
                roomName: room.name,
                key: reaction.getRelation()?.key ?? '',
                senderName: room.getMember(sender)?.name ?? sender,
                reactedAt: reaction.getTs(),
                message: toMessage(event, room, userId, null)
              }
            })
        )
    )
    return Promise.resolve({ mentions, threads, reactions })
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    return Promise.resolve(
      room && userId
        ? readThreadSummaries(room, userId, this.#threadPrefs(roomId))
        : []
    )
  }

  /** An event the server has and the client has not loaded; null if none. */
  async #fetchEvent(
    roomId: string,
    eventId: string
  ): Promise<MatrixEvent | null> {
    try {
      return new MatrixEvent(await this.#client.fetchRoomEvent(roomId, eventId))
    } catch {
      return null
    }
  }

  /** In the account data, so that it follows the user from device to device. */
  fetchPrivateReceipts(): Promise<boolean> {
    return Promise.resolve(this.#isPrivateReceipts())
  }

  #isPrivateReceipts(): boolean {
    return (
      this.#client.getAccountData(PRIVATE_RECEIPTS_TYPE as never)?.getContent()
        .enabled === true
    )
  }

  async savePrivateReceipts(
    isPrivate: boolean
  ): Promise<Result<SaveRoomMuteError>> {
    try {
      await this.#client.setAccountData(
        PRIVATE_RECEIPTS_TYPE as never,
        { enabled: isPrivate } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  async saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    const room = this.#client.getRoom(roomId)
    try {
      for (const target of targets) {
        // The SDK derives the thread of the receipt from the event itself.
        // The last reply of a thread may be known from its summary only
        // (the thread not loaded yet): the event is then fetched
        const event =
          room?.findEventById(target.eventId) ??
          (await this.#fetchEvent(roomId, target.eventId))
        if (!event) return { ok: false, error: 'event_not_found' }
        await this.#client.sendReadReceipt(
          event,
          this.#isPrivateReceipts() ? ReceiptType.ReadPrivate : ReceiptType.Read
        )
        // Remembered here: the SDK may drop its local echo, and the server
        // may be slow to echo it (readMainState)
        const marks = this.#readMarks.get(roomId) ?? new Map<string, string>()
        marks.set(target.threadId, target.eventId)
        this.#readMarks.set(roomId, marks)
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#scheduleNotify()
    return { ok: true }
  }
}
