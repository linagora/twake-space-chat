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
import {
  fetchRoomIndex,
  findIndexedRooms,
  pickCatchUpRooms,
  type IndexedRoomPeople
} from './roomIndex'
import { subscribeToIncoming } from './subscribeToIncoming'

/** Rooms a caller waits for: `pending` until the sync has brought them. */
interface RoomWait {
  /** Every room of the wait: subscribed to until the wait ends. */
  rooms: readonly string[]
  pending: Set<string>
  resolve: () => void
  reject: (error: Error) => void
}

/** After the end of a ring: its end must have passed when the screens read it. */
const RING_END_MARGIN_MS = 1000

/**
 * Chat data read from a Simplified Sliding Sync connection of matrix-js-sdk.
 * It only listens: starting the client and the sync belongs to the
 * composition root.
 */
export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()
  readonly #slidingSync: SlidingSync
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
  /** What changed since the last notification, by kind and room. */
  readonly #pending = new Map<string, Change>()
  /** By room, then by thread (`main` included): the receipts this device sent. */
  readonly #readMarks = new Map<string, Map<string, string>>()
  #isNotifyScheduled = false
  /** A response is being read: the receipts may not be held yet (D518). */
  #isResponseOpen = false
  /** Asks for the threads of the rooms with a gap, once a response is read. */
  readonly #flushParticipated: () => void
  /** The room open on screen, subscribed to with the rooms caught up. */
  #openRoomId: string | null = null
  /** A room was opened and the response that brings it is not in yet. */
  #isOpening = false
  /** The recent rooms the window of the sync left out (D503). */
  readonly #caughtUp = new Set<string>()
  /** The rooms the search of the list found past the window (D504). */
  #searched = new Set<string>()
  /** Read again after the first response and after the sync starts over. */
  #isIndexStale = true
  /** The recent rooms are caught up once per index, the window widened. */
  #isCaughtUp = false
  /**
   * Every room of the account, asked once the list stopped widening, at once
   * for whoever needs it (PR #1379).
   */
  #index: Promise<ReadonlyMap<string, IndexedRoomPeople>> | null = null
  /** How many rooms the account has; null before the first response. */
  #count: number | null = null
  /** Those asking for the index before the first response. */
  #indexWaiters: (() => void)[] = []
  /** Those waiting for the index to be asked, who ask none (links, adoption). */
  #backgroundWaiters: (() => void)[] = []
  /** How many rooms the account has, past the window; 0 while all fit. */
  #countPastWindow = 0
  /** Rooms forgotten here: no choice waits for them. */
  readonly #forgotten = new Set<string>()
  /** Who waits for rooms to come in a response read whole (D518). */
  readonly #waits = new Set<RoomWait>()

  constructor(
    client: MatrixClient,
    slidingSync: SlidingSync,
    /** Fed with every message read here: encrypted rooms are searched there. */
    searchIndex?: SearchIndex,
    /** A supervised bot account (D945): what it sends is marked. */
    options: { isSupervised?: boolean } = {}
  ) {
    this.#client = client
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
      // The room list holds the settings saved here before the sync echoes them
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
    // The SDK reads the receipts after it said Complete, in the extensions of
    // its last stage: from a response to its last extension, nothing tells the
    // screens (D518)
    slidingSync.on(SlidingSyncEvent.Lifecycle, (state, _response, error) => {
      if (state === SlidingSyncState.RequestFinished && !error)
        this.#isResponseOpen = true
    })
    slidingSync.on(SlidingSyncEvent.Lifecycle, (state, response, error) => {
      // An error may have lost updates, or the server dropped the connection
      if (error) {
        this.#isIndexStale = true
        this.#failWaits(error)
      }
      if (state !== SlidingSyncState.Complete) return
      const count = this.#countRooms(response?.lists[ROOM_LIST]?.count)
      if (this.#isIndexStale) {
        this.#isIndexStale = false
        this.#isCaughtUp = false
        // Whoever waited for this response is not held until the list settled
        if (this.#indexWaiters.length > 0) this.#askIndex(count)
      }
      this.#catchUpOnceWidened(count)
    })
    // What the client holds changes outside the sliding sync room data too:
    // timelines (thread replies too), receipts, redactions, and a message
    // sent from here getting its server id
    const note = (kind: Change['kind'], roomId?: string): void => {
      this.#scheduleNotify({ kind, roomId })
    }
    client.on(RoomEvent.Timeline, (event, room) => {
      note('timeline', room?.roomId)
      // A ring turns into a missed call with no event to say so (D577)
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
    // A message read late, once its key came from the backup or a device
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
    // A thread marked resolved by someone else (D56)
    client.on(RoomStateEvent.Events, event => {
      note('state', event.getRoomId())
    })
    // Push rules (mute) and room account data (marked unread)
    client.on(ClientEvent.AccountData, (event, previous) => {
      // Another device changed a level: the open room shows it too. The first
      // sync of a page load sends the rules too, with nothing held before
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
    // A name made of members, named again once they are loaded (D144)
    client.on(RoomEvent.Name, room => {
      note('state', room.roomId)
    })
    // Trust moves with the sync too: a device signed elsewhere, a new device
    client.on(CryptoEvent.UserTrustStatusChanged, () => {
      note('crypto')
    })
    client.on(CryptoEvent.DevicesUpdated, () => {
      note('crypto')
    })
    client.on(RoomEvent.LocalEchoUpdated, (event, room, oldEventId) => {
      const eventId = event.getId()
      if (oldEventId && eventId && oldEventId !== eventId) {
        this.messageSender.recordServerId(oldEventId, eventId)
      }
      note('timeline', room.roomId)
    })
    // Flushed by `watchResponses`: after the room, its events and the
    // receipts of the extensions are made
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

  /**
   * One notification for a burst of events: listeners refetch once. What
   * changed is kept even while a response is open (D518), and told when it
   * closes. A call without a change is unknown: everything is read again.
   */
  #scheduleNotify(change: Change = { kind: 'all' }): void {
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
    messageId: string,
    thumbnail = false
  ): Promise<AttachmentContentResult> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (!event) return { ok: false, error: 'not_found' }
    try {
      const data = await downloadAttachment(this.#client, event, thumbnail)
      return data ? { ok: true, data } : { ok: false, error: 'not_found' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  fetchAttachmentStreamUrl(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<string | null> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    return Promise.resolve(
      event && !event.isEncrypted()
        ? attachmentStreamUrl(this.#client, event, thumbnail)
        : null
    )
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
    // End-to-end encrypted (or unknown) room: the homeserver never sees the link
    if (
      !this.#client.getRoom(roomId) ||
      (await isRoomEncrypted(this.#client, roomId))
    )
      return null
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

  /**
   * Registered once the client started, so that it comes after the extensions
   * of the SDK (receipts included): the sync is `ready`, and the screens told,
   * only once a whole response is read (D518). Called by the composition root.
   */
  watchResponses(): void {
    this.#slidingSync.registerExtension({
      // Never sent: an undefined request leaves the key out of the body
      name: () => 'response_read',
      onRequest: () => Promise.resolve(undefined),
      onResponse: () => Promise.resolve(),
      when: () => ExtensionState.PostProcess,
      // Called for every response, whatever the extensions it holds
      onResponseComplete: () => {
        this.#isResponseOpen = false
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
    // Already open: the subscriptions stand, a resend would abort the sync
    // request in flight
    if (roomId === this.#openRoomId) return Promise.resolve()
    this.#isOpening = true
    this.#openRoomId = roomId
    this.#saveSubscriptions()
    return Promise.resolve()
  }

  /**
   * The index is asked for every account once the list stopped widening (see
   * `#askIndexOnceSettled`), or at once by a click on « Message » or a search;
   * the links and the adoption of an opened room wait for the background one
   * (D774). The conversation with a person is found there, whatever the list
   * loaded. A failure is told to those who ask, and asked again.
   */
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
      // ponytail: asked again at the next response of the sync, about every 30 s
      if (this.#index === request) this.#index = null
      this.#isIndexStale = true
    })
  }

  /** A room joined or left elsewhere: the index read lacks it, read again. */
  #countRooms(count: number | undefined): number {
    if (count !== undefined && this.#count !== null && count !== this.#count)
      this.#index = null
    this.#count = count ?? 0
    return this.#count
  }

  /**
   * The last index failed and the list no longer widens: a background reader
   * asks again at once rather than wait for the next response of the sync
   * (up to its long poll), as nothing competes with it any more.
   */
  #isRetryDue(): boolean {
    return (
      this.#isIndexStale && this.#count !== null && !this.roomList.isWidening()
    )
  }

  /**
   * Perf: never while a step of the list is in flight, it would slow it. No
   * catch-up below the automatic maximum: the list holds every room.
   */
  #askIndexOnceSettled(): void {
    if (
      this.#index === null &&
      this.#count !== null &&
      !this.#isIndexStale &&
      !this.roomList.isWidening()
    )
      this.#askIndex(this.#count)
  }

  /**
   * No index yet: a background reader waits for the one the list asks (or
   * asks again after a failure, `#isRetryDue`); a forced one waits for the
   * first response, `until` at the latest, or asks it at once.
   */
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

  /**
   * The index of the rooms: waits for the first response, then for the
   * request, `until` at the latest; asks again after a failure or a delay.
   * Not forced, it asks none and has no deadline of its own: it follows the
   * one the list asks, answering or failing with it (D774).
   */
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

  /**
   * The server keeps in its window the rooms of the last event, of any type:
   * the rooms of the last messages it left out are subscribed to, and come
   * to the list as any other (D503). Once the small first window (D559) has
   * widened by itself.
   */
  #catchUpOnceWidened(count: number): void {
    const [, end = 0] =
      this.#slidingSync.getListParams(ROOM_LIST)?.ranges[0] ?? []
    if (this.#isCaughtUp || end + 1 < Math.min(count, ROOM_LIST_STEP)) return
    this.#isCaughtUp = true
    // Every room is in the window already: nothing to catch up
    this.#countPastWindow = count > end + 1 ? count : 0
    // Once the index is asked: the catch-up waits for its delay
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

  /**
   * Subscribes to the rooms and answers once a response that brings them has
   * been read whole (D518): the choice of the conversation is made on them.
   * Rejects when the sync fails meanwhile, or when they have not all come by
   * `until` (left meanwhile, never sent): the deadline only ends the wait in
   * an error, it never decides a room, and the index is read again, so the
   * next click no longer waits for a room it no longer lists. The rooms are
   * subscribed to for the wait alone.
   */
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

  /** The rooms named so that the search finds them, the sync has not brought. */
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

  /** One set: the SDK replaces every subscription with the one it is given. */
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
        // The SDK derives the thread of the receipt from the event itself.
        // The last reply of a thread may be known from its summary only
        // (the thread not loaded yet): the event is then fetched
        const event = await this.#pins.findEvent(roomId, target.eventId)
        if (!event) return { ok: false, error: 'event_not_found' }
        await this.#client.sendReadReceipt(
          event,
          this.accountPrefs.isPrivateReceipts()
            ? ReceiptType.ReadPrivate
            : ReceiptType.Read
        )
        // The read marker of the room (m.fully_read), which other clients
        // of the user show as « read up to here »; it has no thread
        if (target.threadId === MAIN_TIMELINE) {
          // The receipt went: a marker refused fails nothing
          await this.#client
            .setRoomReadMarkersHttpRequest(
              roomId,
              event.getId() ?? target.eventId
            )
            .catch(() => undefined)
        }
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
