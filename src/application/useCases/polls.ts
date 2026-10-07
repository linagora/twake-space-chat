import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type Polls, type SavePollError } from '@/application/ports/Polls'
import { readNewPoll } from '@/domain/poll'
import { type Result } from '@/domain/result'

/** `invalid_poll`: no question, or fewer than two answers (or more than 20). */
export type CreatePollError = 'invalid_poll' | SavePollError

export type CreatePoll = (
  roomId: string,
  question: string,
  answers: readonly string[],
  input: InputMethod
) => Promise<Result<CreatePollError>>

/** Never tracks the question nor the answers: only how many. */
export function makeCreatePoll(deps: {
  polls: Polls
  analytics: Analytics
}): CreatePoll {
  const { polls, analytics } = deps

  return async (roomId, question, answers, input) => {
    const poll = readNewPoll(question, answers)
    analytics.track({
      name: 'poll_created',
      roomId,
      answerCount: poll?.answers.length ?? 0,
      input
    })
    const result: Result<CreatePollError> = poll
      ? await polls.saveStart(roomId, poll.question, poll.answers)
      : { ok: false, error: 'invalid_poll' }
    if (!result.ok) {
      analytics.track({
        name: 'poll_create_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type VotePoll = (
  roomId: string,
  pollId: string,
  answerId: string,
  input: InputMethod
) => Promise<Result<SavePollError>>

export function makeVotePoll(deps: {
  polls: Polls
  analytics: Analytics
}): VotePoll {
  const { polls, analytics } = deps

  return async (roomId, pollId, answerId, input) => {
    analytics.track({ name: 'poll_voted', roomId, input })
    const result = await polls.saveResponse(roomId, pollId, answerId)
    if (!result.ok) {
      analytics.track({
        name: 'poll_vote_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type EndPoll = (
  roomId: string,
  pollId: string,
  input: InputMethod
) => Promise<Result<SavePollError>>

export function makeEndPoll(deps: {
  polls: Polls
  analytics: Analytics
}): EndPoll {
  const { polls, analytics } = deps

  return async (roomId, pollId, input) => {
    analytics.track({ name: 'poll_ended', roomId, input })
    const result = await polls.saveEnd(roomId, pollId)
    if (!result.ok) {
      analytics.track({
        name: 'poll_end_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}
