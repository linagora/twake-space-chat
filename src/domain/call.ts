/**
 * Calls (phase 7): MatrixRTC for who is in the call, LiveKit for the media.
 *
 * - `no_focus`: the homeserver announces no call server (well-known).
 * - `no_permission`: the room does not let the user join a call (power level
 *   of the membership state event).
 * - `token_failed`: the token service refused or did not answer.
 * - `media_failed`: no microphone or camera could be opened.
 * - `connection_failed`: the call server could not be reached.
 */
export type CallError =
  | 'no_focus'
  | 'no_permission'
  | 'room_not_found'
  | 'token_failed'
  | 'media_failed'
  | 'connection_failed'

/** One device of a user in the call, as MatrixRTC announces it. */
export interface CallMember {
  userId: string
  deviceId: string
}

/** What the user chose before joining: remembered for the next call. */
export interface CallChoice {
  withCamera: boolean
  withMicrophone: boolean
  /** Null: the default device of the browser. */
  audioInputId: string | null
  videoInputId: string | null
}

/** By default a call starts with the microphone only (plan, phase 7). */
export const DEFAULT_CALL_CHOICE: CallChoice = {
  withCamera: false,
  withMicrophone: true,
  audioInputId: null,
  videoInputId: null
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
}

export interface MediaDevice {
  id: string
  label: string
}

/**
 * The people of a call, one entry per user, not per device: a user in the
 * call from two devices is one person in the call.
 */
export function countCallPeople(members: readonly CallMember[]): number {
  return new Set(members.map(member => member.userId)).size
}

/**
 * The call rings for the user: a direct conversation where someone else is
 * in a call the user has not joined.
 */
export function isRinging(
  members: readonly CallMember[],
  ownUserId: string,
  isDirect: boolean,
  isJoined: boolean
): boolean {
  return (
    isDirect && !isJoined && members.some(member => member.userId !== ownUserId)
  )
}
