import { type Result } from '@/domain/result'

export type SavePollError = 'room_not_found' | 'request_failed'

export interface Polls {
  saveStart(
    roomId: string,
    question: string,
    answers: readonly string[],
    maxSelections: number,
    isAnonymous: boolean
  ): Promise<Result<SavePollError>>
  saveEdit(
    roomId: string,
    pollId: string,
    question: string,
    answers: readonly string[],
    maxSelections: number,
    isAnonymous: boolean
  ): Promise<Result<SavePollError>>
  saveResponse(
    roomId: string,
    pollId: string,
    answerIds: readonly string[]
  ): Promise<Result<SavePollError>>
  saveEnd(roomId: string, pollId: string): Promise<Result<SavePollError>>
}
