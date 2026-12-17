import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type Polls, type SavePollError } from '@/application/ports/Polls'
import { readNewPoll } from '@/domain/poll'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type CreatePollError = 'invalid_poll' | SavePollError

export interface PollOptions {
  isMultiple: boolean
  isAnonymous: boolean
}

export type CreatePoll = (
  roomId: string,
  question: string,
  answers: readonly string[],
  options: PollOptions,
  input: InputMethod
) => Promise<Result<CreatePollError>>

export function makeCreatePoll(deps: {
  polls: Polls
  analytics: Analytics
}): CreatePoll {
  const { polls, analytics } = deps

  return (roomId, question, answers, options, input) => {
    const poll = readNewPoll(question, answers)
    return tracked(
      analytics,
      {
        name: 'poll_created',
        roomId,
        answerCount: poll?.answers.length ?? 0,
        input
      },
      async (): Promise<Result<CreatePollError>> =>
        poll
          ? polls.saveStart(
              roomId,
              poll.question,
              poll.answers,
              options.isMultiple ? poll.answers.length : 1,
              options.isAnonymous
            )
          : { ok: false, error: 'invalid_poll' },
      errorCode => ({ name: 'poll_create_failed', roomId, errorCode })
    )
  }
}

export type VotePoll = (
  roomId: string,
  pollId: string,
  answerIds: readonly string[],
  input: InputMethod
) => Promise<Result<SavePollError>>

export function makeVotePoll(deps: {
  polls: Polls
  analytics: Analytics
}): VotePoll {
  const { polls, analytics } = deps

  return (roomId, pollId, answerIds, input) =>
    tracked(
      analytics,
      { name: 'poll_voted', roomId, input },
      () => polls.saveResponse(roomId, pollId, answerIds),
      errorCode => ({ name: 'poll_vote_failed', roomId, errorCode })
    )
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

  return (roomId, pollId, input) =>
    tracked(
      analytics,
      { name: 'poll_ended', roomId, input },
      () => polls.saveEnd(roomId, pollId),
      errorCode => ({ name: 'poll_end_failed', roomId, errorCode })
    )
}

export type EditPoll = (
  roomId: string,
  pollId: string,
  question: string,
  answers: readonly string[],
  options: PollOptions,
  input: InputMethod
) => Promise<Result<CreatePollError>>

export function makeEditPoll(deps: {
  polls: Polls
  analytics: Analytics
}): EditPoll {
  const { polls, analytics } = deps

  return (roomId, pollId, question, answers, options, input) => {
    const poll = readNewPoll(question, answers)
    return tracked(
      analytics,
      { name: 'poll_edited', roomId, input },
      async (): Promise<Result<CreatePollError>> =>
        poll
          ? polls.saveEdit(
              roomId,
              pollId,
              poll.question,
              poll.answers,
              options.isMultiple ? poll.answers.length : 1,
              options.isAnonymous
            )
          : { ok: false, error: 'invalid_poll' },
      errorCode => ({ name: 'poll_edit_failed', roomId, errorCode })
    )
  }
}
