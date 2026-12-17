import { type Message } from './message'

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

export type CallJoinResult =
  { ok: true } | { ok: false; error: CallError; status?: number }

export type CallMediaKind = 'microphone' | 'camera' | 'screen'

export interface CallMember {
  userId: string
  deviceId: string
  joinedAt?: number
}

export interface CallChoice {
  withCamera: boolean
  withMicrophone: boolean
  withoutRing?: true
}

export const DEFAULT_CALL_CHOICE: CallChoice = {
  withCamera: false,
  withMicrophone: true
}

export interface CallTile {
  id: string
  userId: string
  isLocal: boolean
  isScreen: boolean
  hasVideo: boolean
  isMuted: boolean
  isSpeaking: boolean
  hasHandRaised: boolean
  facingMode: 'user' | 'environment' | null
}

export function shouldMirror(
  tile: Pick<CallTile, 'isLocal' | 'isScreen' | 'facingMode'>
): boolean {
  return tile.isLocal && !tile.isScreen && tile.facingMode !== 'environment'
}

export interface CallCaption {
  id: string
  userId: string
  text: string
  isFinal: boolean
}

export type RecordingMode = 'screen_recording' | 'transcript'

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

export type CallBackgroundEffect = 'none' | 'blur-light' | 'blur-strong'

export type CallDeviceKind = 'audioinput' | 'audiooutput' | 'videoinput'

export interface CallDevices {
  devices: readonly MediaDevice[]
  activeId: string | null
}

export function currentDeviceId(
  devices: readonly MediaDevice[],
  activeId: string | null
): string | null {
  return devices.some(device => device.id === activeId)
    ? activeId
    : (devices[0]?.id ?? null)
}

export function countCallPeople(members: readonly CallMember[]): number {
  return new Set(members.map(member => member.userId)).size
}

export const RING_MS = 60_000

export const RING_FALLBACK_GRACE_MS = 2_000

export interface CallRing {
  roomId: string
  eventId: string
  until: number
  isDeclined: boolean
  isQuiet?: true
}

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

export function isRinging(
  members: readonly CallMember[],
  ownUserId: string,
  isDirect: boolean,
  isJoined: boolean,
  leftAt: number | null = null
): boolean {
  return (
    isDirect &&
    !isJoined &&
    members.some(
      member =>
        member.userId !== ownUserId &&
        (leftAt === null || (member.joinedAt ?? Infinity) > leftAt)
    ) &&
    !members.some(member => member.userId === ownUserId)
  )
}

const CALL_THREAD_MAX_AGE_MS = 12 * 60 * 60 * 1000
const CALL_THREAD_RACE_MS = 30_000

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
