import { type MeetActionError } from '@/domain/call'
import { type Result } from '@/domain/result'

export interface MeetCall {
  token: string
}

export interface MeetingActions {
  isExpired(call: MeetCall): boolean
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
