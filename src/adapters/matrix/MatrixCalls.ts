import {
  ClientEvent,
  EventType,
  MatrixEventEvent,
  Method,
  MsgType,
  RoomEvent,
  RoomStateEvent,
  SyncState,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import {
  MatrixRTCSessionEvent,
  MatrixRTCSessionManagerEvents
} from 'matrix-js-sdk/lib/matrixrtc'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import {
  type CallServerResult,
  type Calls,
  type MediaKeyListener
} from '@/application/ports/Calls'
import { type CallError, type CallMember } from '@/domain/call'
import { type Result } from '@/domain/result'

import { chooseCallEncryption, isRoomCallMembership } from './callEncryption'
import { CALL_THREAD_KEY } from './callThread'
import { liveState } from './liveState'

/** A ring lasts at most this long, whatever the sender says (MSC4075); same cap in public/push-display.js. */
const MAX_RING_MS = 120_000
/** How far back the timeline of a room in a call is read for its ring. */
const RING_SCAN = 20
/** The ring of a call (MSC4075), and its earlier name. */
const RING_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCNotification,
  EventType.CallNotify
])
/** The membership of a device in a call, a state event per device. */
const CALL_MEMBER_TYPE: string = EventType.GroupCallMemberPrefix

/** The ring of a call (MSC4075), as the one who starts the call sends it. */
function readRing(event: MatrixEvent): { until: number } | null {
  if (!RING_EVENT_TYPES.has(event.getType())) return null
  const content = event.getContent<{
    sender_ts?: unknown
    lifetime?: unknown
    notification_type?: unknown
    notify_type?: unknown
  }>()
  if ((content.notification_type ?? content.notify_type) !== 'ring') {
    return null
  }
  const sentAt =
    typeof content.sender_ts === 'number' ? content.sender_ts : event.getTs()
  const lifetime =
    typeof content.lifetime === 'number' ? content.lifetime : MAX_RING_MS
  return { until: sentAt + Math.min(lifetime, MAX_RING_MS) }
}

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

/** The membership events of the devices in the call now, with their content. */
function liveMemberEvents(
  room: Room,
  now: number
): {
  userId: string
  deviceId: string
  stateKey: string
  createdAt: number
  content: Record<string, unknown>
}[] {
  const state = liveState(room)
  const events = state?.getStateEvents(EventType.GroupCallMemberPrefix) ?? []
  return events.flatMap(event => {
    const content = event.getContent<{
      application?: unknown
      call_id?: unknown
      device_id?: unknown
      expires?: unknown
      created_ts?: unknown
    }>()
    const userId = event.getSender()
    if (typeof content.device_id !== 'string' || !userId) return []
    // The call of the room only: not another RTC application or call
    if (!isRoomCallMembership(content)) return []
    const createdAt =
      typeof content.created_ts === 'number'
        ? content.created_ts
        : event.getTs()
    const expires = typeof content.expires === 'number' ? content.expires : 0
    if (expires > 0 && createdAt + expires <= now) return []
    return [
      {
        userId,
        deviceId: content.device_id,
        stateKey: event.getStateKey() ?? '',
        createdAt,
        content: event.getContent<Record<string, unknown>>()
      }
    ]
  })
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
  readonly #listeners = new Set<() => void>()
  /** The rooms someone else rang for, and until when the ring lasts. */
  readonly #rings = new Map<string, number>()

  constructor(client: MatrixClient, focusUrl: () => Promise<string | null>) {
    this.#client = client
    this.#focusUrl = focusUrl
    const notify = (): void => {
      this.#listeners.forEach(listener => {
        listener()
      })
    }
    // Whoever starts a call rings the room (MSC4075): the others are asked.
    // In an encrypted room the ring arrives encrypted: read once decrypted
    const consider = (event: MatrixEvent, room: Room): void => {
      if (event.getSender() === client.getUserId()) return
      const ring = readRing(event)
      if (!ring || ring.until <= Date.now()) return
      this.#rings.set(room.roomId, ring.until)
      notify()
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
    if (client.isInitialSyncComplete()) void this.#leaveVanishedCalls()
    client.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionStarted, notify)
    client.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionEnded, notify)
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
          .sendStateEvent(
            room.roomId,
            CALL_MEMBER_TYPE as never,
            {} as never,
            member.stateKey
          )
          .catch(() => undefined)
      }
    }
  }

  async fetchCallServer(
    roomId: string,
    focusUrl: string
  ): Promise<CallServerResult> {
    try {
      const openidToken = await this.#client.getOpenIdToken()
      const response = await fetch(`${focusUrl}/sfu/get`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          room: roomId,
          openid_token: openidToken,
          device_id: this.#client.getDeviceId()
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!response.ok) return { ok: false, error: 'token_failed' }
      const body = (await response.json()) as { url?: unknown; jwt?: unknown }
      return typeof body.url === 'string' && typeof body.jwt === 'string'
        ? {
            ok: true,
            server: {
              url: body.url,
              token: body.jwt,
              // The room by default; the call decides (fetchCallEncryption)
              isEncrypted:
                this.#client.getRoom(roomId)?.hasEncryptionStateEvent() === true
            }
          }
        : { ok: false, error: 'token_failed' }
    } catch {
      return { ok: false, error: 'token_failed' }
    }
  }

  saveJoin(
    roomId: string,
    focusUrl: string,
    options: { isVideo: boolean; isRinging: boolean; isEncrypted: boolean }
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
      sendNotificationEvent: (content: Record<string, unknown>) =>
        this.#client.http.authedRequest(
          Method.Put,
          `/rooms/${encodeURIComponent(roomId)}/send/${EventType.RTCNotification}/${this.#client.makeTxnId()}`,
          undefined,
          content
        )
    })
    session.on(MatrixRTCSessionEvent.MembershipsChanged, () => {
      this.#listeners.forEach(listener => {
        listener()
      })
    })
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
        ...(options.isRinging ? { notificationType: 'ring' as const } : {})
      }
    )
    return Promise.resolve({ ok: true })
  }

  fetchCallEncryption(roomId: string): Promise<boolean> {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve(false)
    // The room decides, as Element Call does (D430). Only a call already
    // going on under the old rule keeps the flag its starter wrote
    return Promise.resolve(
      chooseCallEncryption(liveMemberEvents(room, Date.now())) ??
        room.hasEncryptionStateEvent()
    )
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
  }

  async saveCallThreadRoot(roomId: string, text: string): Promise<void> {
    // A reader who may join a call but not post (a viewer of a space)
    // opens no thread: the message would stay « not sent »
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return
    if (!liveState(room)?.maySendEvent(EventType.RoomMessage, userId)) return
    // The SDK types no content of its own beside a message
    await this.#client.sendEvent(roomId, EventType.RoomMessage, {
      msgtype: MsgType.Text,
      body: text,
      'm.mentions': {},
      [CALL_THREAD_KEY]: {}
    } as never)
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

  fetchRingingRoomIds(): Promise<readonly string[]> {
    const now = Date.now()
    // A ring that came before this listened (the first sync of the session)
    // is still in the timeline of the room whose call goes on
    for (const room of this.#client.getRooms()) {
      if (callMembersOf(room, now).length === 0) continue
      for (const event of room
        .getLiveTimeline()
        .getEvents()
        .slice(-RING_SCAN)) {
        if (event.getSender() === this.#client.getUserId()) continue
        const ring = readRing(event)
        if (ring && ring.until > now) {
          this.#rings.set(
            room.roomId,
            Math.max(ring.until, this.#rings.get(room.roomId) ?? 0)
          )
        }
      }
    }
    for (const [roomId, until] of this.#rings) {
      if (until <= now) this.#rings.delete(roomId)
    }
    return Promise.resolve([...this.#rings.keys()])
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}
