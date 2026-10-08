import {
  ClientEvent,
  ThreadEvent,
  EventType,
  MatrixEventEvent,
  RelationType,
  ReceiptType,
  Direction,
  type MatrixClient,
  type MatrixEvent,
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
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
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
  type RoomTag
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type SavedMessage } from '@/domain/savedMessages'
import { toIndexedMessage } from '@/domain/search'
import { type ThreadResolution, type ThreadSummary } from '@/domain/thread'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixMessageSender } from './MatrixMessageSender'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixRoomListReader } from './MatrixRoomListReader'
import { isBotMember, readRoomBotCommands } from './botCommands'
import { decryptShown } from './decryptShown'
import { isShownMessage } from './isShownMessage'
import { isMention } from './isShownMessage'
import { readLinkPreview } from './linkPreview'
import { liveState } from './liveState'
import { localEcho, sameJson } from './localEcho'
import {
  downloadAttachment,
  fetchAuthenticatedMedia
} from './matrixAttachments'
import { displayNameOf, toPerson } from './members'
import {
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readActivity, readRoomThreads, type Activity } from './readActivity'
import { readBody } from './readBody'
import {
  readMessages,
  readPinnedIds,
  readRoomInfo,
  readThreadMessages,
  readVersionText,
  toMessage
} from './readMessages'
import { readNotificationLevel } from './roomFlags'
import { readResolvedThreadIds, THREAD_RESOLVED } from './threadResolved'

/** How old a live message may be and still be news (clock skew). */
const INCOMING_GRACE_MS = 10_000
const HISTORY_PAGE_SIZE = 30

/**
 * Chat data read from a Simplified Sliding Sync connection of matrix-js-sdk.
 * It only listens: starting the client and the sync belongs to the
 * composition root.
 */
export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()
  readonly #slidingSync: SlidingSync
  readonly #notifications: MatrixNotificationSettings
  readonly #sender: MatrixMessageSender
  readonly #prefs: MatrixAccountPrefs
  readonly #roomList: MatrixRoomListReader
  #syncState: SyncState = 'initial'
  readonly #listeners = new Set<() => void>()
  /** By room, then by thread (`main` included): the receipts this device sent. */
  readonly #readMarks = new Map<string, Map<string, string>>()
  #isNotifyScheduled = false
  constructor(
    client: MatrixClient,
    slidingSync: SlidingSync,
    /** Fed with every message read here: encrypted rooms are searched there. */
    searchIndex?: SearchIndex
  ) {
    this.#client = client
    this.#slidingSync = slidingSync
    this.#notifications = new MatrixNotificationSettings(client)
    this.#sender = new MatrixMessageSender(client, () => {
      this.#scheduleNotify()
    })
    this.#prefs = new MatrixAccountPrefs(client, () => {
      this.#scheduleNotify()
    })
    this.#roomList = new MatrixRoomListReader(
      client,
      slidingSync,
      this.#snapshots,
      this.#notifications,
      this.#readMarks,
      roomId => this.#prefs.threadPrefs(roomId),
      () => {
        this.#scheduleNotify()
      }
    )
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
        this.#sender.recordServerId(oldEventId, eventId)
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
        listener({
          roomId: room.roomId,
          roomName: room.name,
          messageId: event.getId() ?? '',
          senderName: event.sender?.name ?? senderId,
          text: event.isDecryptionFailure() ? '' : readBody(event),
          isOwn: senderId === userId,
          isDirect: this.#roomList.directRoomIds().has(room.roomId),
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
    decryptShown(this.#client, room.getLiveTimeline().getEvents())
    return Promise.resolve(
      readMessages(room, userId, this.#prefs.threadPrefs(roomId)).filter(
        message => !this.#prefs.isIgnored(message.senderId)
      )
    )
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

  saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>> {
    return this.#notifications.saveNotificationLevel(roomId, level)
  }

  fetchNotificationSettings(): Promise<NotificationSettings> {
    return this.#notifications.fetchNotificationSettings()
  }

  saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>> {
    return this.#notifications.saveNotificationSettings(settings)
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
        ? readRoomInfo(
            room,
            readNotificationLevel(this.#notifications.pushRules(), roomId)
          )
        : null
    )
  }

  async fetchRoomMembers(roomId: string): Promise<readonly RoomMember[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    // Sliding sync loads members lazily: the list needs the full one
    await room.loadMembersIfNeeded().catch(() => undefined)
    return room.getJoinedMembers().map(member => ({
      ...toPerson(member),
      isBot: isBotMember(room, member.userId)
    }))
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

  fetchIgnoredUsers(): Promise<readonly string[]> {
    return this.#prefs.fetchIgnoredUsers()
  }

  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    return this.#prefs.saveIgnoredUser(userId, isIgnored)
  }

  /** Pinned or quoted events out of the timeline, fetched once. */
  readonly #fetchedEvents = new Map<string, MatrixEvent>()

  async #findEvent(
    roomId: string,
    eventId: string
  ): Promise<MatrixEvent | null> {
    const held =
      this.#client.getRoom(roomId)?.findEventById(eventId) ??
      this.#fetchedEvents.get(eventId)
    if (held) return held
    try {
      const event = this.#client.getEventMapper()(
        await this.#client.fetchRoomEvent(roomId, eventId)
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
      liveState(room)
        ?.getStateEvents(EventType.RoomPinnedEvents, '')
        ?.getContent()
    )
    const { value, isEchoed } = localEcho<readonly string[]>(
      this.#pins.get(room.roomId),
      synced,
      sameJson
    )
    if (isEchoed) this.#pins.delete(room.roomId)
    return value
  }

  async fetchPins(roomId: string): Promise<RoomPins> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return { messages: [], canChange: false }
    const state = liveState(room)
    const ids = this.#pinnedIds(room)
    // The last pinned is the last of the list (as Element writes it)
    const events = await Promise.all(
      ids.toReversed().map(id => this.#findEvent(room.roomId, id))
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
  ): Promise<Result<RoomRequestError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      const id = await this.#sender.sentEventId(roomId, messageId)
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
    const state = liveState(room)
    return Promise.resolve({
      isResolved: readResolvedThreadIds(room).has(threadId),
      canChange: state?.maySendStateEvent(THREAD_RESOLVED, userId) ?? false
    })
  }

  async saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>> {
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
        .map(id => ({ userId: id, name: displayNameOf(room, id) }))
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
    if (thread) decryptShown(this.#client, thread.liveTimeline.getEvents())
    return (
      readThreadMessages(room, threadId, userId)?.filter(
        message => !this.#prefs.isIgnored(message.senderId)
      ) ?? null
    )
  }

  saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<Result<SendAttachmentError>> {
    return this.#sender.saveAttachment(roomId, file, threadId, onProgress)
  }

  saveMessage(
    roomId: string,
    text: string,
    replyToId: string | null,
    mentions: readonly Mention[],
    command: BotCommand | null = null,
    isEmote = false
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveMessage(
      roomId,
      text,
      replyToId,
      mentions,
      command,
      isEmote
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
    return this.#sender.saveThreadReply(
      roomId,
      threadId,
      text,
      mentions,
      command,
      isEmote
    )
  }

  saveResend(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveResend(roomId, messageId)
  }

  saveDiscard(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveDiscard(roomId, messageId)
  }

  saveEdit(
    roomId: string,
    messageId: string,
    text: string
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveEdit(roomId, messageId, text)
  }

  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveReaction(roomId, messageId, key)
  }

  saveRedaction(
    roomId: string,
    eventId: string
  ): Promise<Result<RoomRequestError>> {
    return this.#sender.saveRedaction(roomId, eventId)
  }

  saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>> {
    return this.#sender.saveReport(roomId, messageId, reason)
  }

  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>> {
    return this.#sender.saveForward(fromRoomId, messageId, toRoomId)
  }

  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? readRoomBotCommands(room) : [])
  }

  async fetchMedia(mxcUrl: string, size: number): Promise<MediaContent | null> {
    try {
      const response = await fetchAuthenticatedMedia(this.#client, mxcUrl, size)
      if (!response?.ok) return null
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
    return this.#roomList.saveMoreRooms()
  }

  fetchRoomList(): Promise<readonly RoomListItem[]> {
    return this.#roomList.fetchRoomList()
  }

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return this.#roomList.fetchSpaceRooms(spaceId)
  }

  fetchRoomFlags(roomId: string): Promise<RoomFlags> {
    return this.#roomList.fetchRoomFlags(roomId)
  }

  saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>> {
    return this.#roomList.saveRoomTag(roomId, tag)
  }

  saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>> {
    return this.#roomList.saveMarkedUnread(roomId, isMarkedUnread)
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    return this.#roomList.fetchRoomReadState(roomId)
  }

  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow> {
    return this.#prefs.fetchThreadFollow(roomId, threadId)
  }

  saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>> {
    return this.#prefs.saveThreadPref(roomId, threadId, pref)
  }

  fetchSavedMessages(): Promise<readonly SavedMessage[]> {
    return this.#prefs.fetchSavedMessages()
  }

  saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>> {
    return this.#prefs.saveSavedMessage(roomId, messageId, isSaved)
  }

  fetchActivity(): Promise<Activity> {
    return Promise.resolve(
      readActivity(this.#client, roomId => this.#prefs.threadPrefs(roomId))
    )
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    return Promise.resolve(
      readRoomThreads(this.#client, roomId, this.#prefs.threadPrefs(roomId))
    )
  }

  fetchPrivateReceipts(): Promise<boolean> {
    return this.#prefs.fetchPrivateReceipts()
  }

  savePrivateReceipts(isPrivate: boolean): Promise<Result<RoomRequestError>> {
    return this.#prefs.savePrivateReceipts(isPrivate)
  }

  async saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    try {
      for (const target of targets) {
        // The SDK derives the thread of the receipt from the event itself.
        // The last reply of a thread may be known from its summary only
        // (the thread not loaded yet): the event is then fetched
        const event = await this.#findEvent(roomId, target.eventId)
        if (!event) return { ok: false, error: 'event_not_found' }
        await this.#client.sendReadReceipt(
          event,
          this.#prefs.isPrivateReceipts()
            ? ReceiptType.ReadPrivate
            : ReceiptType.Read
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
