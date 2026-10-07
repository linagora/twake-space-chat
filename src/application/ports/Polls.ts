import { type Result } from '@/domain/result'

export type SavePollError = 'room_not_found' | 'request_failed'

/** Polls (MSC3381, D54): the events a poll is made of. */
export interface Polls {
  saveStart(
    roomId: string,
    question: string,
    answers: readonly string[]
  ): Promise<Result<SavePollError>>
  saveResponse(
    roomId: string,
    pollId: string,
    answerId: string
  ): Promise<Result<SavePollError>>
  saveEnd(roomId: string, pollId: string): Promise<Result<SavePollError>>
}
