import { type CallMember } from '@/domain/call'

export interface CallView {
  members: readonly CallMember[]
  peopleCount: number
  /** The user is in this call, from this device. */
  isJoined: boolean
}

/** The call the user is in, from this device. */
export interface Session {
  roomId: string
  /** Meet knows the call by it. */
  token: string
  isEncrypted: boolean
  isCaptioning: boolean
  hasStartedSubtitles: boolean
  isDirect: boolean
  /** Someone else was in the call: leaving it then ends a direct call. */
  hasHadPeer: boolean
  /** The automatic leave of a direct call waiting for its grace time. */
  leaveTimer: ReturnType<typeof setTimeout> | null
  /** Closes the frame of the call; null for a call of the media of Chat. */
  closeFrame: (() => void) | null
}

/** What the pieces of the call controls share; one writer per field. */
export interface CallState {
  /** Null when in no call. */
  session: Session | null
  /**
   * The calls the user was in: one left while others stay does not ring
   * again; forgotten once it ends.
   */
  attended: Set<string>
  /** Set while joining, before there is a session: the keys come first. */
  stopKeys: (() => void) | null
  declinedCalls: number
  notify: () => void
}
