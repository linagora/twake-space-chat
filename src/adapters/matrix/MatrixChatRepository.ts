import {
  ClientEvent,
  MatrixEventEvent,
  ReceiptType,
  type MatrixClient,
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
import { type ThreadResolution, type ThreadSummary } from '@/domain/thread'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixMessageSender } from './MatrixMessageSender'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixPins } from './MatrixPins'
import { MatrixRoomListReader } from './MatrixRoomListReader'
import { MatrixTimelines } from './MatrixTimelines'
import { feedSearchIndex } from './feedSearchIndex'
import { readLinkPreview } from './linkPreview'
import {
  downloadAttachment,
  fetchAuthenticatedMedia
} from './matrixAttachments'
import {
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readActivity, readRoomThreads, type Activity } from './readActivity'
import { subscribeToIncoming } from './subscribeToIncoming'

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
  readonly #timelines: MatrixTimelines
  readonly #pins: MatrixPins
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
    this.#timelines = new MatrixTimelines(
      client,
      this.#prefs,
      this.#notifications,
      () => {
        this.#scheduleNotify()
      }
    )
    this.#pins = new MatrixPins(client, this.#sender, () => {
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
    if (searchIndex) feedSearchIndex(client, searchIndex)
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

  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void {
    return subscribeToIncoming(
      this.#client,
      () => this.#roomList.directRoomIds(),
      listener
    )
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

  fetchRoomMessages(roomId: string): Promise<readonly Message[]> {
    return this.#timelines.fetchRoomMessages(roomId)
  }

  fetchHasOlderMessages(roomId: string): Promise<boolean> {
    return this.#timelines.fetchHasOlderMessages(roomId)
  }

  saveOlderMessages(roomId: string): Promise<Result<FetchOlderMessagesError>> {
    return this.#timelines.saveOlderMessages(roomId)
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
    return this.#timelines.fetchRoomInfo(roomId)
  }

  fetchRoomMembers(roomId: string): Promise<readonly RoomMember[]> {
    return this.#timelines.fetchRoomMembers(roomId)
  }

  fetchTypingNames(roomId: string): Promise<readonly string[]> {
    return this.#timelines.fetchTypingNames(roomId)
  }

  saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void> {
    return this.#timelines.saveTyping(roomId, isTyping, timeoutMs)
  }

  fetchIgnoredUsers(): Promise<readonly string[]> {
    return this.#timelines.fetchIgnoredUsers()
  }

  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    return this.#timelines.saveIgnoredUser(userId, isIgnored)
  }

  fetchPins(roomId: string): Promise<RoomPins> {
    return this.#pins.fetchPins(roomId)
  }

  savePinned(
    roomId: string,
    messageId: string,
    isPinned: boolean
  ): Promise<Result<RoomRequestError>> {
    return this.#pins.savePinned(roomId, messageId, isPinned)
  }

  fetchThreadResolution(
    roomId: string,
    threadId: string
  ): Promise<ThreadResolution> {
    return this.#timelines.fetchThreadResolution(roomId, threadId)
  }

  saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>> {
    return this.#timelines.saveThreadResolved(roomId, threadId, isResolved)
  }

  fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]> {
    return this.#timelines.fetchMessageVersions(roomId, messageId)
  }

  fetchMessageReaders(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]> {
    return this.#timelines.fetchMessageReaders(roomId, messageId)
  }

  fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null> {
    return this.#timelines.fetchThreadMessages(roomId, threadId)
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
    return this.#timelines.fetchBotCommands(roomId)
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
        const event = await this.#pins.findEvent(roomId, target.eventId)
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
