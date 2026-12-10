import { type Message } from './message'

/**
 * Calls (phase 7): MatrixRTC for who is in the call, LiveKit for the media.
 *
 * - `no_focus`: the homeserver announces no call server (well-known).
 * - `no_permission`: the room does not let the user join a call (power level
 *   of the membership state event).
 * - `token_failed`: the token service refused or did not answer.
 * - `token_refused`: the token service answered with an HTTP error.
 * - `token_bad_response`: its answer was no call server.
 * - `token_timeout`: it did not answer in time.
 * - `media_failed`: no microphone or camera could be opened.
 * - `connection_failed`: the call server could not be reached.
 */
export type CallError =
  | 'no_focus'
  | 'no_permission'
  | 'room_not_found'
  | 'token_failed'
  | 'token_refused'
  | 'token_bad_response'
  | 'token_timeout'
  | 'media_failed'
  | 'connection_failed'
  /** This device is in the call from another tab or frame. */
  | 'joined_elsewhere'
  /** The call drawn in a frame could not open, or failed before the user was in. */
  | 'frame_failed'

/** A join that failed: the HTTP status of a `token_refused` comes with it. */
export type CallJoinResult =
  { ok: true } | { ok: false; error: CallError; status?: number }

export type CallMediaKind = 'microphone' | 'camera' | 'screen'

/** One device of a user in the call, as MatrixRTC announces it. */
export interface CallMember {
  userId: string
  deviceId: string
  /** When this device joined (ms); absent when unknown. */
  joinedAt?: number
}

/** What the user chose before joining: remembered for the next call. */
export interface CallChoice {
  withCamera: boolean
  withMicrophone: boolean
  /** Start the call without ringing (MSC4075 `notification`); never remembered. */
  withoutRing?: true
}

/** By default a call starts with the microphone only (plan, phase 7). */
export const DEFAULT_CALL_CHOICE: CallChoice = {
  withCamera: false,
  withMicrophone: true
}

/** A tile of the call grid: a person, or the screen they share. */
export interface CallTile {
  id: string
  userId: string
  isLocal: boolean
  isScreen: boolean
  hasVideo: boolean
  isMuted: boolean
  isSpeaking: boolean
  /** The participant raised their hand (an attribute Meet sets, D30). */
  hasHandRaised: boolean
  /** The camera looks at the user or away from them; null when unknown. */
  facingMode: 'user' | 'environment' | null
}

/**
 * The own selfie camera shows as in a mirror; never the others, a shared
 * screen or a back camera (D309, workshop 2026-10-22).
 */
export function shouldMirror(
  tile: Pick<CallTile, 'isLocal' | 'isScreen' | 'facingMode'>
): boolean {
  return tile.isLocal && !tile.isScreen && tile.facingMode !== 'environment'
}

/** A line of the live captions, as LiveKit relays what a participant says. */
export interface CallCaption {
  id: string
  userId: string
  text: string
  isFinal: boolean
}

/**
 * What Meet answered to an action in a call (D30): `meet_forbidden` when it
 * refused it to this participant, `meet_failed` otherwise.
 */
/** What Meet records in a room: one at a time. */
export type RecordingMode = 'screen_recording' | 'transcript'

/**
 * What records the call: the call server says whether something does, the
 * metadata of the room, as Meet writes it, says what. Without it, a plain
 * recording: one runs, and it must show as stoppable.
 */
export function recordingModeOf(
  isRecording: boolean,
  metadata: string | undefined
): RecordingMode | null {
  if (!isRecording) return null
  try {
    const parsed: unknown = JSON.parse(metadata ?? '')
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'recording_mode' in parsed &&
      parsed.recording_mode === 'transcript'
    ) {
      return 'transcript'
    }
  } catch {
    // Not what Meet writes: a plain recording
  }
  return 'screen_recording'
}

export type MeetActionError = 'meet_failed' | 'meet_forbidden'

export interface MediaDevice {
  id: string
  label: string
}

/**
 * What the camera shows behind the person (#1115): the picture as it is, or
 * its background blurred, with the two strengths Meet offers.
 */
export type CallBackgroundEffect = 'none' | 'blur-light' | 'blur-strong'

/** The devices a call can choose from; the names of the browser. */
export type CallDeviceKind = 'audioinput' | 'audiooutput' | 'videoinput'

export interface CallDevices {
  devices: readonly MediaDevice[]
  /** The one in use; null without any device. */
  activeId: string | null
}

/**
 * The device in use. None known, or one unplugged: the first, which the
 * browser lists as its default.
 */
export function currentDeviceId(
  devices: readonly MediaDevice[],
  activeId: string | null
): string | null {
  return devices.some(device => device.id === activeId)
    ? activeId
    : (devices[0]?.id ?? null)
}

/**
 * The people of a call, one entry per user, not per device: a user in the
 * call from two devices is one person in the call.
 */
export function countCallPeople(members: readonly CallMember[]): number {
  return new Set(members.map(member => member.userId)).size
}

/** How long a ring lasts when this app starts one (D579). */
export const RING_MS = 60_000

/**
 * A client that sends no ring is waited for this long after the other joined
 * before a direct call asks: the ring of the others comes a moment later.
 */
export const RING_FALLBACK_GRACE_MS = 2_000

/** The ring of a call someone else started (MSC4075). */
export interface CallRing {
  roomId: string
  eventId: string
  /** When it ends (ms). */
  until: number
  /** The user declined it, from any device. */
  isDeclined: boolean
  /** The call was started without ringing (MSC4075 `notification`): no ring. */
  isQuiet?: true
}

/**
 * Whether a call still asks for the user. Its ring decides; a direct call
 * started by a client that sends none asks from a short grace after the other
 * joined until a ring would have ended.
 */
export function ringAsks(
  ring: CallRing | undefined,
  members: readonly CallMember[],
  ownUserId: string,
  isDirect: boolean,
  now: number
): boolean {
  if (ring) return !ring.isQuiet && !ring.isDeclined
  return (
    isDirect &&
    members.some(
      member =>
        member.userId !== ownUserId &&
        (member.joinedAt === undefined ||
          (member.joinedAt + RING_FALLBACK_GRACE_MS <= now &&
            member.joinedAt + RING_MS > now))
    )
  )
}

/**
 * The call rings for the user: someone else is in a call the user has not
 * joined, in a direct conversation, or in a group whose ring (MSC4075) still
 * lasts (`isDirect` is then true as well). Joined from another tab, frame or
 * device, it rings no more: the other frames of Twake Space would take the
 * ring over (D108).
 */
export function isRinging(
  members: readonly CallMember[],
  ownUserId: string,
  isDirect: boolean,
  isJoined: boolean,
  /** When the user last left the call of the room, from any device (ms). */
  leftAt: number | null = null
): boolean {
  return (
    isDirect &&
    !isJoined &&
    // Someone who was in the call before the user left it stays in it: not a
    // new call (the leave may come from another tab, frame or device)
    members.some(
      member =>
        member.userId !== ownUserId &&
        (leftAt === null || (member.joinedAt ?? Infinity) > leftAt)
    ) &&
    !members.some(member => member.userId === ownUserId)
  )
}

/** A root older than this opened the thread of an earlier call (D105). */
const CALL_THREAD_MAX_AGE_MS = 12 * 60 * 60 * 1000
/** Roots this close were sent by two people starting the call at once. */
const CALL_THREAD_RACE_MS = 30_000

/**
 * The thread of the call going on in a channel (D105): the newest root of the
 * main timeline; when two people started the call at once, the first of
 * their roots. Null without one: the call then chats in the channel.
 */
// ponytail: a call has no start time that outlives its starter (who may
// leave first): a call started without a root (another client) takes the
// thread of an earlier call of the last 12 h; a start time kept in a state
// event of the room if that bites
export function findCallThread(
  messages: readonly Pick<Message, 'id' | 'sentAt' | 'isCallThreadRoot'>[],
  now: number
): string | null {
  const roots = messages.filter(
    message =>
      message.isCallThreadRoot === true &&
      now - message.sentAt < CALL_THREAD_MAX_AGE_MS
  )
  const newest = roots.at(-1)
  if (!newest) return null
  return (
    roots.find(root => newest.sentAt - root.sentAt <= CALL_THREAD_RACE_MS)
      ?.id ?? newest.id
  )
}
