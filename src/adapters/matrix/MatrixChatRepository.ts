import {
  ClientEvent,
  EventType,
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
  ExtensionState,
  type SlidingSync,
  SlidingSyncState
} from 'matrix-js-sdk/lib/sliding-sync'

import {
  type ChatRepository,
  type AttachmentContentResult,
  type LinkPreview,
  type MediaAuth,
  type MediaContent,
  type MediaMethod,
  type SyncState,
  type SaveReadReceiptsError,
  type RoomRequestError,
  type SendMessageError,
  type Change
} from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { ignoreExpected } from '@/domain/expected'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { type LinkedMessage, type RoomPins } from '@/domain/message'
import { type IncomingNotice } from '@/domain/notifications'
import { MAIN_TIMELINE, type ReceiptTarget } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type RoomMeetings } from '@/domain/roomMeetings'
import { type ThreadSummary } from '@/domain/thread'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixDriveSaves } from './MatrixDriveSaves'
import { MatrixMessageSender } from './MatrixMessageSender'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixPins } from './MatrixPins'
import {
  MatrixRoomListReader,
  ROOM_LIST,
  ROOM_LIST_STEP
} from './MatrixRoomListReader'
import { MatrixRoomMeetings } from './MatrixRoomMeetings'
import { MatrixScheduledMessages } from './MatrixScheduledMessages'
import { MatrixTimelines } from './MatrixTimelines'
import { readRing } from './callRing'
import { CLICK_DEADLINE_MS, withinDeadline } from './directWorld'
import { feedSearchIndex } from './feedSearchIndex'
import { readLinkPreview } from './linkPreview'
import {
  attachmentStreamUrl,
  downloadAttachment,
  fetchAuthenticatedMedia
} from './matrixAttachments'
import {
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { watchParticipatedThreads } from './participatedThreads'
import { readActivity, readRoomThreads, type Activity } from './readActivity'
import { readMainState } from './readMainState'
import { isRoomEncrypted } from './roomEncryption'
import { RoomEventFinder } from './roomEventFinder'
import {
  fetchRoomIndex,
  findIndexedRooms,
  pickCatchUpRooms,
  type IndexedRoomPeople
} from './roomIndex'
import { subscribeToIncoming } from './subscribeToIncoming'

interface RoomWait {
  rooms: readonly string[]
  pending: Set<string>
  resolve: () => void
  reject: (error: Error) => void
}

const RING_END_MARGIN_MS = 1000

export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()
  readonly #slidingSync: SlidingSync
  readonly #events: RoomEventFinder
  readonly notificationRules: MatrixNotificationSettings
  readonly messageSender: MatrixMessageSender
  readonly scheduledMessages: MatrixScheduledMessages
  readonly driveSaves: MatrixDriveSaves
  readonly accountPrefs: MatrixAccountPrefs
  readonly timelines: MatrixTimelines
  readonly #pins: MatrixPins
  readonly #meetings: MatrixRoomMeetings
  readonly roomList: MatrixRoomListReader
  #syncState: SyncState = 'initial'
  readonly #listeners = new Set<(changes: readonly Change[]) => void>()
  readonly #pending = new Map<string, Change>()
  readonly #readMarks = new Map<string, Map<string, string>>()
  #isNotifyScheduled = false
  #isResponseOpen = false
  readonly #halfApplied = new Set<string | undefined>()
  readonly #flushParticipated: () => void
  #openRoomId: string | null = null
  #isOpening = false
  readonly #caughtUp = new Set<string>()
  #searched = new Set<string>()
  #isIndexStale = true
  #isCaughtUp = false
  #index: Promise<ReadonlyMap<string, IndexedRoomPeople>> | null = null
  #count: number | null = null
  #indexWaiters: (() => void)[] = []
  #backgroundWaiters: (() => void)[] = []
  #countPastWindow = 0
  readonly #forgotten = new Set<string>()
  readonly #waits = new Set<RoomWait>()

  constructor(
    client: MatrixClient,
    slidingSync: SlidingSync,
    searchIndex?: SearchIndex,
    options: { isSupervised?: boolean } = {}
  ) {
    this.#client = client
    this.#events = new RoomEventFinder(client)
    this.#slidingSync = slidingSync
    this.notificationRules = new MatrixNotificationSettings(client)
    this.messageSender = new MatrixMessageSender(
      client,
      () => {
        this.#scheduleNotify()
      },
      options
    )
    this.scheduledMessages = new MatrixScheduledMessages(client, options)
    this.driveSaves = new MatrixDriveSaves(client)
    this.accountPrefs = new MatrixAccountPrefs(
      client,
      () => {
        this.#scheduleNotify()
      },
      roomId => this.roomList.followsAllThreads(roomId)
    )
    this.timelines = new MatrixTimelines(
      client,
      this.accountPrefs,
      this.notificationRules,
      roomId => {
        this.#scheduleNotify(roomId ? { kind: 'timeline', roomId } : undefined)
      }
    )
    this.#pins = new MatrixPins(client, this.messageSender, () => {
      this.#scheduleNotify()
    })
    this.#meetings = new MatrixRoomMeetings(client, this.messageSender, () => {
      this.#scheduleNotify()
    })
    this.roomList = new MatrixRoomListReader(
      client,
      slidingSync,
      this.#snapshots,
      this.notificationRules,
      this.#readMarks,
      roomId => this.accountPrefs.threadPrefs(roomId),
      userId => this.accountPrefs.isIgnored(userId),
      () => {
        this.#scheduleNotify()
      },
      () => this.#isOpening
    )
    if (searchIndex) feedSearchIndex(client, searchIndex)
    slidingSync.on(SlidingSyncEvent.Lifecycle, (state, _response, error) => {
      if (state === SlidingSyncState.RequestFinished && !error)
        this.#isResponseOpen = true
    })
    slidingSync.on(SlidingSyncEvent.Lifecycle, (state, response, error) => {
      if (error) {
        this.#isIndexStale = true
        this.#failWaits(error)
      }
      if (state !== SlidingSyncState.Complete) return
      const count = this.#countRooms(response?.lists[ROOM_LIST]?.count)
      if (this.#isIndexStale) {
        this.#isIndexStale = false
        this.#isCaughtUp = false
        if (this.#indexWaiters.length > 0) this.#askIndex(count)
      }
      this.#catchUpOnceWidened(count)
    })
    const note = (kind: Change['kind'], roomId?: string): void => {
      this.#scheduleNotify({ kind, roomId })
    }
    client.on(RoomEvent.Timeline, (event, room) => {
      note('timeline', room?.roomId)
      const ring = readRing(event)
      if (
        ring &&
        ring.until > Date.now() &&
        event.getSender() !== client.getUserId()
      ) {
        setTimeout(
          () => {
            note('timeline', room?.roomId)
          },
          Math.max(ring.until - Date.now(), 0) + RING_END_MARGIN_MS
        )
      }
    })
    client.on(MatrixEventEvent.Decrypted, event => {
      note('decrypted', event.getRoomId())
    })
    client.on(RoomEvent.Receipt, (_event, room) => {
      note('receipt', room.roomId)
    })
    client.on(RoomEvent.Redaction, (_event, room) => {
      note('timeline', room.roomId)
    })
    client.on(RoomEvent.RedactionCancelled, (_event, room) => {
      note('timeline', room.roomId)
    })
    client.on(RoomStateEvent.Events, event => {
      note('state', event.getRoomId())
    })
    client.on(ClientEvent.AccountData, (event, previous) => {
      const changed =
        event.getType() === (EventType.PushRules as string) &&
        previous !== undefined &&
        JSON.stringify(previous.getContent()) !==
          JSON.stringify(event.getContent())
      note(changed ? 'all' : 'account')
    })
    client.on(ClientEvent.DeleteRoom, roomId => {
      this.#forgotten.add(roomId)
    })
    client.on(RoomEvent.AccountData, (_event, room) => {
      note('account', room.roomId)
    })
    client.on(RoomMemberEvent.Typing, (_event, member) => {
      note('typing', member.roomId)
    })
    client.on(RoomEvent.Name, room => {
      note('state', room.roomId)
    })
    client.on(CryptoEvent.UserTrustStatusChanged, () => {
      note('crypto')
    })
    client.on(CryptoEvent.DevicesUpdated, () => {
      note('crypto')
    })
    client.on(MatrixEventEvent.Replaced, event => {
      this.roomList.dropRows(event.getRoomId())
    })
    client.on(RoomStateEvent.Update, state => {
      this.roomList.dropRows(state.roomId)
    })
    client.on(RoomEvent.LocalEchoUpdated, (event, room, oldEventId) => {
      const eventId = event.getId()
      if (oldEventId && eventId && oldEventId !== eventId) {
        this.messageSender.recordServerId(oldEventId, eventId)
      }
      note('timeline', room.roomId)
    })
    const participated = watchParticipatedThreads(
      client,
      roomId => {
        this.#scheduleNotify({ kind: 'timeline', roomId })
      },
      room =>
        readMainState(
          room,
          client.getSafeUserId(),
          this.#readMarks.get(room.roomId)?.get(MAIN_TIMELINE) ?? null,
          userId => this.accountPrefs.isIgnored(userId)
        ).unreadCount > 0,
      () => this.roomList.isWidening(),
      roomId => roomId === this.#openRoomId
    )
    this.#flushParticipated = participated.flush
    slidingSync.on(SlidingSyncEvent.RoomData, (roomId, roomData) => {
      this.#forgotten.delete(roomId)
      for (const wait of this.#waits) wait.pending.delete(roomId)
      participated.noteRoomData(roomId, roomData)
      this.#snapshots.set(
        roomId,
        normalizeSlidingSyncRoom(roomId, roomData, this.#snapshots.get(roomId))
      )
      this.#scheduleNotify({ kind: 'timeline', roomId })
    })
  }

  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void {
    return subscribeToIncoming(
      this.#client,
      () => this.roomList.directRoomIds(),
      listener,
      roomId => this.accountPrefs.threadPrefs(roomId),
      roomId => this.roomList.followsAllThreads(roomId)
    )
  }

  subscribe(listener: (changes: readonly Change[]) => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #dropRows({ kind, roomId }: Change): void {
    if (kind === 'sync' || kind === 'crypto') return
    this.roomList.dropRows(roomId)
    if (this.#isResponseOpen) this.#halfApplied.add(roomId)
  }

  // A row read while the response was applied holds half of it
  #dropHalfApplied(): void {
    for (const roomId of this.#halfApplied) this.roomList.dropRows(roomId)
    this.#halfApplied.clear()
  }

  #scheduleNotify(change: Change = { kind: 'all' }): void {
    this.#dropRows(change)
    this.#pending.set(`${change.kind}:${change.roomId ?? ''}`, change)
    if (this.#isNotifyScheduled || this.#isResponseOpen) return
    this.#isNotifyScheduled = true
    queueMicrotask(() => {
      this.#isNotifyScheduled = false
      const changes = this.#pending.has('all:')
        ? [{ kind: 'all' as const }]
        : [...this.#pending.values()]
      this.#pending.clear()
      this.#listeners.forEach(listener => {
        listener(changes)
      })
    })
  }

  #maxUploadSize: Promise<number | null> | null = null

  fetchMaxUploadSize(): Promise<number | null> {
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
    messageId: string,
    thumbnail = false
  ): Promise<AttachmentContentResult> {
    const event = await this.#events.find(roomId, messageId)
    if (!event) return { ok: false, error: 'not_found' }
    try {
      const data = await downloadAttachment(this.#client, event, thumbnail)
      return data ? { ok: true, data } : { ok: false, error: 'not_found' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async fetchAttachmentStreamUrl(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<string | null> {
    const event = await this.#events.find(roomId, messageId)
    return event && !event.isEncrypted()
      ? attachmentStreamUrl(this.#client, event, thumbnail)
      : null
  }

  fetchMediaAuth(): Promise<MediaAuth | null> {
    const accessToken = this.#client.getAccessToken()
    return Promise.resolve(
      accessToken
        ? {
            homeserverUrl: this.#client.getHomeserverUrl(),
            accessToken,
            userId: this.#client.getSafeUserId()
          }
        : null
    )
  }

  fetchPins(roomId: string): Promise<RoomPins> {
    return this.#pins.fetchPins(roomId)
  }

  fetchLinkedMessage(
    roomId: string,
    eventId: string
  ): Promise<LinkedMessage | null> {
    return this.#pins.fetchLinkedMessage(roomId, eventId)
  }

  savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>> {
    return this.#pins.savePinned(roomId, messageIds, isPinned)
  }

  fetchRoomMeetings(roomId: string): Promise<RoomMeetings> {
    return this.#meetings.fetchRoomMeetings(roomId)
  }

  saveNewRoomMeeting(
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting
  ): Promise<Result<SendMessageError>> {
    return this.#meetings.saveNewRoomMeeting(roomId, text, meeting)
  }

  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>> {
    return this.#meetings.saveRoomMeeting(roomId, messageId)
  }

  saveMeetingShared(
    roomId: string,
    id: string
  ): Promise<Result<SendMessageError>> {
    return this.#meetings.saveMeetingShared(roomId, id)
  }

  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>> {
    return this.#meetings.saveMeetingRemoved(roomId, id)
  }

  saveMeetingLevel(roomId: string): Promise<void> {
    return this.#meetings.saveMeetingLevel(roomId)
  }

  async fetchMedia(
    mxcUrl: string,
    size: number,
    method: MediaMethod = 'crop'
  ): Promise<MediaContent | null> {
    try {
      const response = await fetchAuthenticatedMedia(
        this.#client,
        mxcUrl,
        size,
        method
      )
      if (!response?.ok) return null
      return {
        data: new Uint8Array(await response.arrayBuffer()),
        mimeType: response.headers.get('content-type') ?? 'image/png'
      }
    } catch {
      return null
    }
  }

  async fetchLinkPreview(
    roomId: string,
    url: string
  ): Promise<LinkPreview | null> {
    if (
      !this.#client.getRoom(roomId) ||
      (await isRoomEncrypted(this.#client, roomId))
    )
      return null
    try {
      const response = await this.#client.getUrlPreview(
        url,
        Math.floor(Date.now() / 60_000) * 60_000
      )
      return readLinkPreview(response)
    } catch {
      return null
    }
  }

  watchResponses(): void {
    this.#slidingSync.registerExtension({
      name: () => 'response_read',
      onRequest: () => Promise.resolve(undefined),
      onResponse: () => Promise.resolve(),
      when: () => ExtensionState.PostProcess,
      onResponseComplete: () => {
        this.#isResponseOpen = false
        this.#dropHalfApplied()
        this.#isOpening = false
        this.#syncState = 'ready'
        this.roomList.continueFilling()
        this.#askIndexOnceSettled()
        this.#scheduleNotify({ kind: 'sync' })
        this.#flushParticipated()
        this.#releaseWaits()
        return Promise.resolve()
      }
    })
  }

  fetchSyncState(): Promise<SyncState> {
    return Promise.resolve(this.#syncState)
  }

  saveOpenRoom(roomId: string): Promise<void> {
    if (roomId === this.#openRoomId) return Promise.resolve()
    this.#isOpening = true
    this.#openRoomId = roomId
    this.#saveSubscriptions()
    return Promise.resolve()
  }

  #askIndex(count: number): void {
    const request: Promise<ReadonlyMap<string, IndexedRoomPeople>> =
      count > 0
        ? fetchRoomIndex(this.#client, count)
        : Promise.resolve(new Map())
    this.#index = request
    for (const wake of this.#indexWaiters.splice(0)) wake()
    for (const wake of this.#backgroundWaiters.splice(0)) wake()
    if (this.#countPastWindow > 0) void this.#catchUpRooms()
    request.catch((error: unknown) => {
      ignoreExpected(
        error,
        'the callers of the index get the failure, this only asks again'
      )
      if (this.#index === request) this.#index = null
      this.#isIndexStale = true
    })
  }

  #countRooms(count: number | undefined): number {
    if (count !== undefined && this.#count !== null && count !== this.#count)
      this.#index = null
    this.#count = count ?? 0
    return this.#count
  }

  #isRetryDue(): boolean {
    return (
      this.#isIndexStale && this.#count !== null && !this.roomList.isWidening()
    )
  }

  #askIndexOnceSettled(): void {
    if (
      this.#index === null &&
      this.#count !== null &&
      !this.#isIndexStale &&
      !this.roomList.isWidening()
    )
      this.#askIndex(this.#count)
  }

  async #startIndex(until: number, isForced: boolean): Promise<void> {
    if (!isForced && !this.#isRetryDue()) {
      await new Promise<void>(resolve => this.#backgroundWaiters.push(resolve))
    } else if (this.#count === null) {
      await withinDeadline(
        new Promise<void>(resolve => this.#indexWaiters.push(resolve)),
        until
      )
    } else {
      this.#askIndex(this.#count)
    }
  }

  async fetchIndex(
    until = Date.now() + CLICK_DEADLINE_MS,
    isForced = true
  ): Promise<ReadonlyMap<string, IndexedRoomPeople>> {
    if (this.#index === null) await this.#startIndex(until, isForced)
    const request = this.#index ?? this.fetchIndex(until, isForced)
    try {
      return await (isForced ? withinDeadline(request, until) : request)
    } catch (error) {
      if (this.#index === request) this.#index = null
      throw error
    }
  }

  #catchUpOnceWidened(count: number): void {
    const [, end = 0] =
      this.#slidingSync.getListParams(ROOM_LIST)?.ranges[0] ?? []
    if (this.#isCaughtUp || end + 1 < Math.min(count, ROOM_LIST_STEP)) return
    this.#isCaughtUp = true
    this.#countPastWindow = count > end + 1 ? count : 0
    if (this.#countPastWindow > 0 && this.#index !== null)
      void this.#catchUpRooms()
  }

  async #catchUpRooms(): Promise<void> {
    try {
      const index = await this.fetchIndex()
      const missing = pickCatchUpRooms(
        index,
        roomId => this.#snapshots.has(roomId) || this.#caughtUp.has(roomId)
      )
      if (missing.length === 0) return
      for (const roomId of missing) this.#caughtUp.add(roomId)
      this.#saveSubscriptions()
    } catch (error) {
      ignoreExpected(
        error,
        'the list stays as the window left it, and the index is asked again'
      )
      // Nothing to report
    }
  }

  saveCandidateRooms(
    roomIds: readonly string[],
    until = Date.now() + CLICK_DEADLINE_MS
  ): Promise<void> {
    const rooms = roomIds.filter(roomId => !this.#forgotten.has(roomId))
    if (rooms.length === 0) return Promise.resolve()
    const wait: RoomWait = {
      rooms,
      pending: new Set(rooms),
      resolve: () => undefined,
      reject: () => undefined
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const done = new Promise<void>((resolve, reject) => {
      wait.resolve = resolve
      wait.reject = reject
      this.#waits.add(wait)
      timer = setTimeout(
        () => {
          this.#waits.delete(wait)
          if (this.#count !== null) this.#askIndex(this.#count)
          reject(new Error('Candidate rooms did not arrive in time'))
        },
        Math.max(until - Date.now(), 0)
      )
    })
    this.#saveSubscriptions()
    return done.finally(() => {
      clearTimeout(timer)
      this.#waits.delete(wait)
      this.#saveSubscriptions()
    })
  }

  #releaseWaits(): void {
    for (const wait of this.#waits) {
      if (wait.pending.size > 0) continue
      this.#waits.delete(wait)
      wait.resolve()
    }
  }

  #failWaits(error: Error): void {
    for (const wait of this.#waits) wait.reject(error)
    this.#waits.clear()
  }

  async saveRoomSearch(query: string): Promise<void> {
    const found = await this.#findPastWindow(query)
    if (found.length === 0 && this.#searched.size === 0) return
    this.#searched = new Set(found)
    this.#saveSubscriptions()
  }

  async #findPastWindow(query: string): Promise<string[]> {
    if (query.trim() === '' || this.#countPastWindow === 0) return []
    try {
      return findIndexedRooms(await this.fetchIndex(), query, roomId =>
        this.#snapshots.has(roomId)
      )
    } catch (error) {
      ignoreExpected(
        error,
        'the search keeps the rooms already synced, and the index is asked again next time'
      )
      return []
    }
  }

  #saveSubscriptions(): void {
    this.#slidingSync.modifyRoomSubscriptions(
      new Set([
        ...this.#caughtUp,
        ...this.#searched,
        ...[...this.#waits].flatMap(wait => wait.rooms),
        ...(this.#openRoomId ? [this.#openRoomId] : [])
      ])
    )
  }

  fetchActivity(): Promise<Activity> {
    return Promise.resolve(
      readActivity(
        this.#client,
        roomId => this.accountPrefs.threadPrefs(roomId),
        roomId => this.roomList.followsAllThreads(roomId)
      )
    )
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    return Promise.resolve(
      readRoomThreads(
        this.#client,
        roomId,
        this.accountPrefs.threadPrefs(roomId)
      )
    )
  }

  async saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    try {
      for (const target of targets) {
        const event = await this.#pins.findEvent(roomId, target.eventId)
        if (!event) return { ok: false, error: 'event_not_found' }
        await this.#client.sendReadReceipt(
          event,
          this.accountPrefs.isPrivateReceipts()
            ? ReceiptType.ReadPrivate
            : ReceiptType.Read
        )
        if (target.threadId === MAIN_TIMELINE) {
          await this.#client
            .setRoomReadMarkersHttpRequest(
              roomId,
              event.getId() ?? target.eventId
            )
            .catch(() => undefined)
        }
        const marks = this.#readMarks.get(roomId) ?? new Map<string, string>()
        marks.set(target.threadId, target.eventId)
        this.#readMarks.set(roomId, marks)
        this.roomList.dropRows(roomId)
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#scheduleNotify()
    return { ok: true }
  }
}
