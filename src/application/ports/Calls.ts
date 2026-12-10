import { type CallError, type CallMember, type CallRing } from '@/domain/call'
import { type Result } from '@/domain/result'

/** Where the media of a call go: the LiveKit server and a token for it. */
export interface CallServer {
  url: string
  token: string
  /** The media is encrypted end to end (D25): the choice of the call. */
  isEncrypted: boolean
}

/** A media key of a participant of the call, as MatrixRTC shares it. */
export type MediaKeyListener = (
  key: Uint8Array,
  index: number,
  participantId: string
) => void

export type CallServerResult =
  | { ok: true; server: CallServer }
  | { ok: false; error: CallError; status?: number; errcode?: string }

/** Who is in which call (MatrixRTC, MSC4143): the signalling of calls. */
export interface Calls {
  /** The token service of the homeserver; null when it announces none. */
  fetchFocusUrl(): Promise<string | null>
  /** The LiveKit server and a token for this room, from the token service. */
  fetchCallServer(roomId: string, focusUrl: string): Promise<CallServerResult>
  /**
   * Announces the user in the call of the room, until `saveLeave`.
   * `isRinging`: whoever starts the call rings everyone of the room
   * (MSC4075); nothing is sent when the call already goes on. `isQuiet`
   * (present only when true) notifies without ringing (`notification`).
   */
  saveJoin(
    roomId: string,
    focusUrl: string,
    options: {
      isVideo: boolean
      isRinging: boolean
      isQuiet?: true
      isEncrypted: boolean
    }
  ): Promise<Result<CallError>>
  /**
   * Whether the call of the room is encrypted: when its room is (D430), and
   * nothing a member writes changes it.
   */
  fetchCallEncryption(roomId: string): Promise<boolean>
  saveLeave(roomId: string): Promise<void>
  /**
   * This device is in the call of the room: one tab or frame holds it, as
   * LiveKit takes one connection per device and drops the older one.
   */
  fetchIsJoined(roomId: string): Promise<boolean>
  /**
   * Sends the message that opens the thread of the call (D105): marked, so
   * that every member finds it; its replies are the chat of the call.
   */
  saveCallThreadRoot(roomId: string, text: string): Promise<void>
  /** The devices in the call of the room now, the user's included. */
  fetchCallMembers(roomId: string): Promise<readonly CallMember[]>
  /** The rooms where a call is going on. */
  fetchActiveCallRoomIds(): Promise<readonly string[]>
  /**
   * The rings of others (MSC4075) that still last: the user is asked to join,
   * direct conversation or group, unless they declined.
   */
  fetchRings(): Promise<readonly CallRing[]>
  /** Tells the one who rang that the user declines (MSC4075). */
  saveDecline(roomId: string): Promise<void>
  /** Someone declined the ring this user sent in the room. */
  fetchIsRingDeclined(roomId: string): Promise<boolean>
  /**
   * When the user last left the call of the room, from any of their devices,
   * read from the room state; null when never or while in it.
   */
  fetchLeftAt(roomId: string, ownUserId: string): Promise<number | null>
  /**
   * The media keys of the call of the room (the user's own included), from
   * now on and those already known. Returns the unsubscribe.
   */
  subscribeMediaKeys(roomId: string, listener: MediaKeyListener): () => void
  /** Calls the listener when the members of a call change. */
  subscribe(listener: () => void): () => void
}
