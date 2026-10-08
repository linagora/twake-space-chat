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

export type CallMediaKind = 'microphone' | 'camera' | 'screen'

/** One device of a user in the call, as MatrixRTC announces it. */
export interface CallMember {
  userId: string
  deviceId: string
}

/** What the user chose before joining: remembered for the next call. */
export interface CallChoice {
  withCamera: boolean
  withMicrophone: boolean
  /**
   * The media is encrypted end to end, without what Meet does with it
   * (recording, captions, transcription): chosen by whoever starts the call,
   * followed by those who join it.
   */
  isEncrypted: boolean
  /** Null: the default device of the browser. */
  audioInputId: string | null
  videoInputId: string | null
}

/** By default a call starts with the microphone only (plan, phase 7). */
export const DEFAULT_CALL_CHOICE: CallChoice = {
  withCamera: false,
  withMicrophone: true,
  isEncrypted: true,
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
  /** The participant raised their hand (an attribute Meet sets, D30). */
  hasHandRaised: boolean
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
export type MeetActionError = 'meet_failed' | 'meet_forbidden'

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
 * The call rings for the user: someone else is in a call the user has not
 * joined, in a direct conversation, or in a group whose ring (MSC4075) still
 * lasts (`isDirect` is then true as well).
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
