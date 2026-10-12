import { type MeetActionError } from '@/domain/call'
import { type Result } from '@/domain/result'

/** The call Meet knows: its LiveKit token names the Meet room and the participant. */
export interface MeetCall {
  token: string
}

/**
 * What Meet does for a call beyond the media (DECISION.md D30): recording,
 * live captions, the LinTO transcription, the raised hands. Every action is
 * authenticated with the LiveKit token of the call, minted by Meet.
 */
export interface MeetingActions {
  /** True once Meet no longer takes the token of the call: it lives an hour. */
  isExpired(call: MeetCall): boolean
  /** True when both tokens are for the same call of Meet. */
  isSameCall(call: MeetCall, other: MeetCall): boolean
  startRecording(call: MeetCall): Promise<Result<MeetActionError>>
  stopRecording(call: MeetCall): Promise<Result<MeetActionError>>
  startSubtitles(call: MeetCall): Promise<Result<MeetActionError>>
  startTranscription(call: MeetCall): Promise<Result<MeetActionError>>
  stopTranscription(call: MeetCall): Promise<Result<MeetActionError>>
  setHandRaised(
    call: MeetCall,
    isRaised: boolean
  ): Promise<Result<MeetActionError>>
}
