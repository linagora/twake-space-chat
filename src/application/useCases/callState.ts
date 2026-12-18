import { type CallMember } from '@/domain/call'

export interface CallView {
  members: readonly CallMember[]
  peopleCount: number
  isJoined: boolean
}

export interface Session {
  roomId: string
  token: string
  isEncrypted: boolean
  isCaptioning: boolean
  hasStartedSubtitles: boolean
  isDirect: boolean
  hasHadPeer: boolean
  leaveTimer: ReturnType<typeof setTimeout> | null
  closeFrame: (() => void) | null
}

export interface CallState {
  session: Session | null
  attended: Set<string>
  stopKeys: (() => void) | null
  declinedCalls: number
  notify: () => void
}
