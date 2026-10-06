import {
  EventTimeline,
  EventType,
  RoomEvent,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import {
  MatrixRTCSessionEvent,
  MatrixRTCSessionManagerEvents
} from 'matrix-js-sdk/lib/matrixrtc'

import {
  type CallServerResult,
  type Calls,
  type MediaKeyListener
} from '@/application/ports/Calls'
import { type CallError, type CallMember } from '@/domain/call'
import { type Result } from '@/domain/result'

/** A ring lasts at most this long, whatever the sender says (MSC4075). */
const MAX_RING_MS = 120_000
/** The ring of a call (MSC4075), and its earlier name. */
const RING_EVENT_TYPES: ReadonlySet<string> = new Set([
  EventType.RTCNotification,
  EventType.CallNotify
])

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
 * Calls through MatrixRTC (MSC4143) with a LiveKit focus: the token service
 * of the well-known hands out the LiveKit URL and a token (MSC4195, its
 * `/sfu/get` endpoint), and the call membership is a state event of the room
 * (`org.matrix.msc3401.call.member`), the default of matrix-js-sdk.
 */
export class MatrixCalls implements Calls {
  readonly #client: MatrixClient
  readonly #focusUrl: () => Promise<string | null>
  readonly #listeners = new Set<() => void>()
  /** Listens to the members of the call of a room, once per room. */
  readonly #watch: (roomId: string) => void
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
    // Whoever starts a call rings the room (MSC4075): the others are asked
    client.on(RoomEvent.Timeline, (event: MatrixEvent, room?: Room) => {
      if (!room || event.getSender() === client.getUserId()) return
      const ring = readRing(event)
      if (!ring || ring.until <= Date.now()) return
      this.#rings.set(room.roomId, ring.until)
      notify()
    })
    const manager = client.matrixRTC
    manager.on(MatrixRTCSessionManagerEvents.SessionStarted, notify)
    manager.on(MatrixRTCSessionManagerEvents.SessionEnded, notify)
    // The members of each call: watched as their sessions appear
    const watched = new Set<string>()
    const watch = (roomId: string): void => {
      const room = client.getRoom(roomId)
      if (!room || watched.has(roomId)) return
      watched.add(roomId)
      manager
        .getRoomSession(room)
        .on(MatrixRTCSessionEvent.MembershipsChanged, notify)
    }
    manager.on(MatrixRTCSessionManagerEvents.SessionStarted, watch)
    this.#watch = watch
  }

  fetchFocusUrl(): Promise<string | null> {
    return this.#focusUrl()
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
        })
      })
      if (!response.ok) return { ok: false, error: 'token_failed' }
      const body = (await response.json()) as { url?: unknown; jwt?: unknown }
      return typeof body.url === 'string' && typeof body.jwt === 'string'
        ? {
            ok: true,
            server: {
              url: body.url,
              token: body.jwt,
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
    options: { isVideo: boolean; isRinging: boolean }
  ): Promise<Result<CallError>> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) {
      return Promise.resolve({ ok: false, error: 'room_not_found' })
    }
    // The membership is a state event: a room may keep it to moderators
    const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
    if (!state?.maySendStateEvent(EventType.GroupCallMemberPrefix, userId)) {
      return Promise.resolve({ ok: false, error: 'no_permission' })
    }
    const session = this.#client.matrixRTC.getRoomSession(room)
    this.#watch(roomId)
    const deviceId = this.#client.getDeviceId() ?? ''
    session.joinRTCSession(
      // The member id the token service gives LiveKit: `<user>:<device>`
      { userId, deviceId, memberId: `${userId}:${deviceId}` },
      [{ type: 'livekit', livekit_service_url: focusUrl }],
      { type: 'livekit', focus_selection: 'oldest_membership' },
      {
        callIntent: options.isVideo ? 'video' : 'audio',
        // In an encrypted room, each device shares a media key with the
        // others (to-device, encrypted): LiveKit sees only ciphertext (D25)
        manageMediaKeys: room.hasEncryptionStateEvent(),
        ...(options.isRinging ? { notificationType: 'ring' as const } : {})
      }
    )
    return Promise.resolve({ ok: true })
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

  async saveLeave(roomId: string): Promise<void> {
    const room = this.#client.getRoom(roomId)
    if (!room) return
    await this.#client.matrixRTC
      .getRoomSession(room)
      .leaveRoomSession()
      .catch(() => undefined)
  }

  fetchCallMembers(roomId: string): Promise<readonly CallMember[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return Promise.resolve([])
    this.#watch(roomId)
    return Promise.resolve(
      this.#client.matrixRTC
        .getRoomSession(room)
        .memberships.map(membership => ({
          userId: membership.userId,
          deviceId: membership.deviceId
        }))
    )
  }

  fetchActiveCallRoomIds(): Promise<readonly string[]> {
    return Promise.resolve(
      this.#client
        .getRooms()
        .filter(
          room =>
            this.#client.matrixRTC.getActiveRoomSession(room) !== undefined
        )
        .map(room => room.roomId)
    )
  }

  fetchRingingRoomIds(): Promise<readonly string[]> {
    const now = Date.now()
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
