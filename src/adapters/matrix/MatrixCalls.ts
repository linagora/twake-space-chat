import {
  ClientEvent,
  EventType,
  MatrixEventEvent,
  Method,
  MsgType,
  RelationType,
  RoomEvent,
  RoomStateEvent,
  SyncState,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import {
  MatrixRTCSessionEvent,
  type MatrixRTCSession,
  MatrixRTCSessionManagerEvents
} from 'matrix-js-sdk/lib/matrixrtc'

import { REQUEST_TIMEOUT_MS, retryAfterMs, wait } from '@/adapters/http'
import {
  type CallServerResult,
  type Calls,
  type MediaKeyListener
} from '@/application/ports/Calls'
import {
  type DiagnosticCause,
  type Diagnostics
} from '@/application/ports/Diagnostics'
import {
  RING_MS,
  type CallError,
  type CallMember,
  type CallRing
} from '@/domain/call'
import { expected } from '@/domain/expected'
import { CALL_MEMBER_TYPE } from '@/domain/extensions'
import { type Result } from '@/domain/result'

import {
  liveMemberEvents,
  nextMemberExpiry,
  readDeclinedRing,
  readQuietCall,
  readRing
} from './callRing'
import { CALL_THREAD_KEY } from './callThread'
import { liveState } from './liveState'
import { OutgoingCalls } from './outgoingCalls'
import { isMatrixErrcode } from './quietLogger'
import { isRoomEncrypted } from './roomEncryption'
import { markedSentByOwner } from './sentByOwner'

/** The longest Retry-After waited for: a user is waiting to start a call. */
const MAX_RETRY_WAIT_MS = 5000

/** The delay after which a busy call server (429, 503) is asked again; null: not at all. */
function retryDelay(response: Response): number | null {
  if (response.status !== 429 && response.status !== 503) return null
  const delay = retryAfterMs(response.headers.get('retry-after'))
  return delay !== null && delay <= MAX_RETRY_WAIT_MS ? delay : null
}

/** How far back the timeline of a room in a call is read for its ring. */
const RING_SCAN = 20

/**
 * The devices in the call of a room, read from its state: one membership
 * event per device (`org.matrix.msc3401.call.member`), empty once left,
 * expired after `expires` from its creation. Read here rather than from the
 * session manager of matrix-js-sdk: with sliding sync, the manager misses
 * the rooms that were in a call before the first sync ended (it computes
 * the memberships asynchronously, after it listed the rooms).
 */
function callMembersOf(room: Room, now: number): CallMember[] {
  return liveMemberEvents(room, now).map(({ userId, deviceId, createdAt }) => ({
    userId,
    deviceId,
    joinedAt: createdAt
  }))
}

/**
 * Calls through MatrixRTC (MSC4143) with a LiveKit focus: the token service
 * of the well-known hands out the LiveKit URL and a token (MSC4195, its
 * `/sfu/get` endpoint), and the call membership is a state event of the room
 * (`org.matrix.msc3401.call.member`), the default of matrix-js-sdk.
 */
export class MatrixCalls implements Calls {
  readonly #client: MatrixClient
  readonly #focusUrl: () => Promise<string | null>
  readonly #diagnostics: Diagnostics | undefined
  readonly #listeners = new Set<() => void>()
  /** The rooms someone else rang for, the ring and until when it lasts. */
  readonly #rings = new Map<
    string,
    { eventId: string; until: number; isQuiet?: true }
  >()
  /** The ring this user last sent, by room. */
  readonly #sentRings = new Map<string, string>()
  /** The calls this user rings, until they leave (their call event). */
  readonly #outgoing = new OutgoingCalls()
  /** The listener that sees someone answer, by room. */
  readonly #answerWatchers = new Map<string, () => void>()
  /** Rings the user declined, and rings of this user someone declined. */
  readonly #declined = new Set<string>()
  /** A supervised bot account: what the owner writes is marked (D943). */
  readonly #isSupervised: boolean
  /** Wakes the screens when the nearest membership expires (nothing else says so). */
  #expiryTimer: ReturnType<typeof setTimeout> | undefined
  readonly #onExpiry = (): void => {
    this.#notify()
    this.#armExpiry()
  }
  readonly #notify = (): void => {
    this.#listeners.forEach(listener => {
      listener()
    })
  }

  constructor(
    client: MatrixClient,
    focusUrl: () => Promise<string | null>,
    diagnostics?: Diagnostics,
    options: { isSupervised?: boolean } = {}
  ) {
    this.#isSupervised = options.isSupervised === true
    this.#client = client
    this.#focusUrl = focusUrl
    this.#diagnostics = diagnostics
    const notify = (): void => {
      this.#notify()
      this.#armExpiry()
    }
    // Whoever starts a call rings the room (MSC4075): the others are asked.
    // In an encrypted room the ring arrives encrypted: read once decrypted
    const consider = (event: MatrixEvent, room: Room): void => {
      if (this.#readRingEvent(event, room.roomId)) notify()
    }
    client.on(RoomEvent.Timeline, (event: MatrixEvent, room?: Room) => {
      if (!room) return
      if (event.isEncrypted() && !event.getClearContent()) {
        event.once(MatrixEventEvent.Decrypted, () => {
          consider(event, room)
        })
        return
      }
      consider(event, room)
    })
    // Who is in which call: every membership event, the end of the first
    // sync (the calls that went on before this session), and the sessions
    // of matrix-js-sdk for the call the user is in
    client.on(RoomStateEvent.Events, (event: MatrixEvent) => {
      if (event.getType() === CALL_MEMBER_TYPE) notify()
    })
    client.on(ClientEvent.Sync, (state: SyncState) => {
      if (state !== SyncState.Prepared) return
      notify()
      void this.#leaveVanishedCalls()
    })
    if (client.isInitialSyncComplete()) {
      void this.#leaveVanishedCalls()
      this.#armExpiry()
    }
    client.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionStarted, notify)
    client.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionEnded, notify)
  }

  /** One timer, for the nearest expiry of all rooms; its firing re-arms it. */
  #armExpiry(): void {
    clearTimeout(this.#expiryTimer)
    this.#expiryTimer = undefined
    const now = Date.now()
    const next = nextMemberExpiry(
      this.#client.getRooms(),
      now,
      this.#client.getUserId() ?? ''
    )
    if (next === null) return
    // setTimeout caps at 2^31 ms: a later expiry re-arms at the cap
    this.#expiryTimer = setTimeout(
      this.#onExpiry,
      Math.min(next - now, 2 ** 31 - 1)
    )
  }

  fetchFocusUrl(): Promise<string | null> {
    return this.#focusUrl()
  }

  /**
   * At start, this device is in no call: a membership of it left by a page
   * that closed or crashed mid-call would keep the call going for hours on
   * a homeserver without delayed events (MSC4140), so that no new call of
   * the room rings. Its device ends it.
   */
  // ponytail: other devices' leftovers stay until they start again; the
  // delayed events of the homeserver end them all within seconds
  async #leaveVanishedCalls(): Promise<void> {
    const userId = this.#client.getUserId()
    const deviceId = this.#client.getDeviceId()
    const now = Date.now()
    for (const room of this.#client.getRooms()) {
      if (this.#client.matrixRTC.getRoomSession(room).isJoined()) continue
      for (const member of liveMemberEvents(room, now)) {
        if (member.userId !== userId || member.deviceId !== deviceId) continue
        await this.#client
          .sendStateEvent(room.roomId, CALL_MEMBER_TYPE, {}, member.stateKey)
          .catch(() => undefined)
      }
    }
  }

  async fetchCallServer(
    roomId: string,
    focusUrl: string
  ): Promise<CallServerResult> {
    let response: Response
    try {
      response = await this.#postCallServer(roomId, focusUrl)
    } catch (error) {
      return this.#unreachable(error)
    }
    if (!response.ok) return this.#refused(response)
    const body = await response.json().then(
      (json: unknown) => json as { url?: unknown; jwt?: unknown } | null,
      () => null
    )
    if (typeof body?.url !== 'string' || typeof body.jwt !== 'string') {
      this.#reportCallServer('bad_answer', { httpStatus: response.status })
      return { ok: false, error: 'token_bad_response' }
    }
    return {
      ok: true,
      server: {
        url: body.url,
        token: body.jwt,
        // The room decides (D430)
        isEncrypted: await isRoomEncrypted(this.#client, roomId)
      }
    }
  }

  /** The token request; a busy server (429, 503) is asked once more after the delay it gave. */
  async #postCallServer(roomId: string, focusUrl: string): Promise<Response> {
    const body = JSON.stringify({
      room: roomId,
      openid_token: await this.#client.getOpenIdToken(),
      device_id: this.#client.getDeviceId()
    })
    const post = (): Promise<Response> =>
      fetch(`${focusUrl}/sfu/get`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    const response = await post()
    const delay = response.ok ? null : retryDelay(response)
    if (delay === null) return response
    await wait(delay)
    return post()
  }

  /** Network, CORS or timeout. Only the error name goes to the diagnostics: its message may carry the focus address. */
  #unreachable(error: unknown): CallServerResult {
    const errorClass = error instanceof Error ? error.name : 'NonError'
    const isTimeout = errorClass === 'TimeoutError'
    this.#reportCallServer(isTimeout ? 'timeout' : 'unreachable', {
      errorClass
    })
    return {
      ok: false,
      error: isTimeout ? 'token_timeout' : 'connection_failed'
    }
  }

  /** The call server answered with an HTTP error: its status and, if it has the shape of one, its errcode. */
  async #refused(response: Response): Promise<CallServerResult> {
    const body = await response.json().then(
      (json: unknown) => json as { errcode?: unknown } | null,
      () => null
    )
    const errcode = isMatrixErrcode(body?.errcode) ? body.errcode : undefined
    const status = response.status
    this.#reportCallServer('refused', {
      httpStatus: status,
      ...(errcode && { errcode })
    })
    return {
      ok: false,
      error: 'token_refused',
      status,
      ...(errcode && { errcode })
    }
  }

  /** Tells the diagnostics why the call server failed: a status or a name, nothing personal. */
  #reportCallServer(
    reason: 'refused' | 'unreachable' | 'timeout' | 'bad_answer',
    cause: DiagnosticCause
  ): void {
    this.#diagnostics?.report(new Error(`call server: ${reason}`), {
      area: 'calls',
      operation: `fetch-call-server:${reason}`,
      cause
    })
  }

  saveJoin(
    roomId: string,
    focusUrl: string,
    options: {
      isVideo: boolean
      isRinging: boolean
      isQuiet?: true
      isEncrypted: boolean
    }
  ): Promise<Result<CallError>> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) {
      return Promise.resolve({ ok: false, error: 'room_not_found' })
    }
    // The membership is a state event: a room may keep it to moderators
    const state = liveState(room)
    if (!state?.maySendStateEvent(EventType.GroupCallMemberPrefix, userId)) {
      return Promise.resolve({ ok: false, error: 'no_permission' })
    }
    const session = this.#client.matrixRTC.getRoomSession(room)
    // ponytail: replaces a private method of matrix-js-sdk 43 (the ring of
    // MSC4075, sent once the first member joined), checked by
    // callPush.integration.spec.ts. The ring goes out in the clear, even in
    // an encrypted room (D108): the push rule of the ring matches its type,
    // which an encrypted event hides, and the push worker has no keys. It
    // tells only what the clear membership of the call already tells.
    Object.assign(session, {
      sendNotificationEvent: async (content: Record<string, unknown>) => {
        const sent = await this.#sendInClear(
          roomId,
          EventType.RTCNotification,
          content
        )
        this.#sentRings.set(roomId, sent.event_id)
        const sentAt = content.sender_ts
        this.#outgoing.start(roomId, {
          ringId: sent.event_id,
          intent: options.isVideo ? 'video' : 'audio',
          startedAt: typeof sentAt === 'number' ? sentAt : Date.now()
        })
        return sent
      }
    })
    // The SDK keeps the session of a room for good: one listener, call after call
    session.off(MatrixRTCSessionEvent.MembershipsChanged, this.#notify)
    session.on(MatrixRTCSessionEvent.MembershipsChanged, this.#notify)
    // Forget a call that never reached saveLeave (shared worker, closed tab):
    // a stale entry would write a line for the old ring with a false duration.
    this.#outgoing.end(roomId, Date.now())
    this.#watchAnswer(roomId, session, room, userId)
    const deviceId = this.#client.getDeviceId() ?? ''
    session.joinRTCSession(
      // The member id the token service gives LiveKit: `<user>:<device>`
      { userId, deviceId, memberId: `${userId}:${deviceId}` },
      [{ type: 'livekit', livekit_service_url: focusUrl }],
      { type: 'livekit', focus_selection: 'oldest_membership' },
      {
        callIntent: options.isVideo ? 'video' : 'audio',
        // An encrypted call: each device shares a media key with the others
        // (to-device, encrypted), LiveKit sees only ciphertext (D25)
        manageMediaKeys: options.isEncrypted,
        ...(options.isRinging
          ? {
              notificationType: 'ring' as const,
              notificationLifetimeMs: RING_MS
            }
          : options.isQuiet
            ? { notificationType: 'notification' as const }
            : {})
      }
    )
    return Promise.resolve({ ok: true })
  }

  /** Someone else joining the call is its answer (the first one counts). */
  #watchAnswer(
    roomId: string,
    session: MatrixRTCSession,
    room: Room,
    userId: string
  ): void {
    const known = this.#answerWatchers.get(roomId)
    if (known) session.off(MatrixRTCSessionEvent.MembershipsChanged, known)
    const watcher = (): void => {
      if (!this.#outgoing.has(roomId)) return
      const now = Date.now()
      if (liveMemberEvents(room, now).some(m => m.userId !== userId)) {
        this.#outgoing.answer(roomId, now)
      }
    }
    this.#answerWatchers.set(roomId, watcher)
    session.on(MatrixRTCSessionEvent.MembershipsChanged, watcher)
  }

  fetchCallEncryption(roomId: string): Promise<boolean> {
    // The room decides, as Element Call does (D430): no member can change it
    return isRoomEncrypted(this.#client, roomId)
  }

  subscribeMediaKeys(roomId: string, listener: MediaKeyListener): () => void {
    const room = this.#client.getRoom(roomId)
    if (!room) return () => undefined
    const session = this.#client.matrixRTC.getRoomSession(room)
    const onKey = (
      key: Uint8Array,
      index: number,
      _membership: unknown,
      rtcBackendIdentity: string
    ): void => {
      // The identity LiveKit knows the participant by (`<user>:<device>`)
      listener(key, index, rtcBackendIdentity)
    }
    session.on(MatrixRTCSessionEvent.EncryptionKeyChanged, onKey)
    session.reemitEncryptionKeys()
    return () => {
      session.off(MatrixRTCSessionEvent.EncryptionKeyChanged, onKey)
    }
  }

  fetchIsJoined(roomId: string): Promise<boolean> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(
      room ? this.#client.matrixRTC.getRoomSession(room).isJoined() : false
    )
  }

  async saveLeave(roomId: string): Promise<void> {
    const room = this.#client.getRoom(roomId)
    if (!room) return
    await this.#client.matrixRTC
      .getRoomSession(room)
      .leaveRoomSession()
      .catch(() => undefined)
    // The caller alone writes the line of the call, once (D108: in the clear)
    const line = this.#outgoing.end(roomId, Date.now())
    if (line) {
      await this.#sendInClear(roomId, line.type, line.content).catch(
        expected('a line not written is a call with no line, nothing else')
      )
    }
  }

  async saveCallThreadRoot(roomId: string, text: string): Promise<void> {
    // A reader who may join a call but not post (a viewer of a space)
    // opens no thread: the message would stay « not sent »
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return
    if (!liveState(room)?.maySendEvent(EventType.RoomMessage, userId)) return
    // The SDK types no content of its own beside a message
    await this.#client.sendEvent(
      roomId,
      EventType.RoomMessage,
      markedSentByOwner(
        {
          msgtype: MsgType.Text,
          body: text,
          'm.mentions': {},
          [CALL_THREAD_KEY]: {}
        },
        this.#isSupervised
      ) as never
    )
  }

  fetchCallMembers(roomId: string): Promise<readonly CallMember[]> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? callMembersOf(room, Date.now()) : [])
  }

  fetchActiveCallRoomIds(): Promise<readonly string[]> {
    const now = Date.now()
    return Promise.resolve(
      this.#client
        .getRooms()
        .filter(room => callMembersOf(room, now).length > 0)
        .map(room => room.roomId)
    )
  }

  fetchLeftAt(roomId: string, ownUserId: string): Promise<number | null> {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve(null)
    // A left device keeps an empty membership event, stamped when it left
    const events = (
      liveState(room)?.getStateEvents(EventType.GroupCallMemberPrefix) ?? []
    ).filter(event => event.getSender() === ownUserId)
    if (callMembersOf(room, Date.now()).some(m => m.userId === ownUserId)) {
      return Promise.resolve(null)
    }
    const left = events
      .filter(event => typeof event.getContent().device_id !== 'string')
      .map(event => event.getTs())
    return Promise.resolve(left.length > 0 ? Math.max(...left) : null)
  }

  /** A ring, or the decline of one; true when it changes what rings. */
  #readRingEvent(event: MatrixEvent, roomId: string): boolean {
    const ownUserId = this.#client.getUserId()
    const declined = readDeclinedRing(event)
    if (declined !== null) {
      const isHeard =
        event.getSender() === ownUserId ||
        this.#sentRings.get(roomId) === declined
      if (isHeard) this.#declined.add(declined)
      return isHeard
    }
    if (event.getSender() === ownUserId) return false
    const quiet = readQuietCall(event)
    return this.#keepRing(
      roomId,
      event.getId(),
      quiet ?? readRing(event),
      quiet
    )
  }

  #keepRing(
    roomId: string,
    eventId: string | undefined,
    ring: { until: number } | null,
    quiet: { until: number } | null
  ): boolean {
    if (!ring || !eventId || ring.until <= Date.now()) return false
    const known = this.#rings.get(roomId)
    // A real ring replaces a quiet notification, never the other way round
    const isLater =
      !known || known.until < ring.until || (known.isQuiet && !quiet)
    if (!isLater) return false
    this.#rings.set(roomId, {
      eventId,
      until: ring.until,
      ...(quiet ? { isQuiet: true as const } : {})
    })
    return true
  }

  // In the clear, even in an encrypted room (D108)
  #sendInClear(
    roomId: string,
    type: string,
    content: Record<string, unknown>
  ): Promise<{ event_id: string }> {
    return this.#client.http.authedRequest(
      Method.Put,
      `/rooms/${encodeURIComponent(roomId)}/send/${type}/${this.#client.makeTxnId()}`,
      undefined,
      content
    )
  }

  async saveDecline(roomId: string): Promise<void> {
    const ring = this.#rings.get(roomId)
    if (!ring || ring.isQuiet) return
    this.#declined.add(ring.eventId)
    await this.#sendInClear(roomId, EventType.RTCDecline, {
      'm.relates_to': {
        rel_type: RelationType.Reference,
        event_id: ring.eventId
      }
    })
  }

  fetchIsRingDeclined(roomId: string): Promise<boolean> {
    const sent = this.#sentRings.get(roomId)
    return Promise.resolve(sent !== undefined && this.#declined.has(sent))
  }

  fetchRings(): Promise<readonly CallRing[]> {
    const now = Date.now()
    // A ring that came before this listened (the first sync of the session)
    // is still in the timeline of the room whose call goes on
    for (const room of this.#client.getRooms()) {
      if (callMembersOf(room, now).length === 0) continue
      for (const event of room
        .getLiveTimeline()
        .getEvents()
        .slice(-RING_SCAN)) {
        this.#readRingEvent(event, room.roomId)
      }
    }
    for (const [roomId, { until }] of this.#rings) {
      if (until <= now) this.#rings.delete(roomId)
    }
    return Promise.resolve(
      [...this.#rings].map(([roomId, { eventId, until, isQuiet }]) => ({
        roomId,
        eventId,
        until,
        isDeclined: this.#declined.has(eventId),
        ...(isQuiet ? { isQuiet } : {})
      }))
    )
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}
