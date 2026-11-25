import { type Result } from '@/domain/result'

export type SavePollError = 'room_not_found' | 'request_failed'

/** Polls (MSC3381, D54): the events a poll is made of. */
export interface Polls {
  saveStart(
    roomId: string,
    question: string,
    answers: readonly string[],
    /** 1, or as many as the answers when one may pick several. */
    maxSelections: number,
    /** Twake Chat hides who voted (D781). */
    isAnonymous: boolean
  ): Promise<Result<SavePollError>>
  /** Replaces the question and answers of a poll nobody voted in. */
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
    /** Empty: the vote is taken back. */
    answerIds: readonly string[]
  ): Promise<Result<SavePollError>>
  saveEnd(roomId: string, pollId: string): Promise<Result<SavePollError>>
}
