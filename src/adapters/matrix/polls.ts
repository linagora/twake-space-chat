import { RelationType, type MatrixEvent, type Room } from 'matrix-js-sdk'

import {
  POLL_ANONYMOUS_KEY,
  POLL_DISCLOSED,
  POLL_END,
  POLL_RESPONSE,
  POLL_START,
  POLL_TEXT,
  POLL_UNDISCLOSED
} from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { tallyPoll, type Poll, type PollAnswer } from '@/domain/poll'
import { randomId } from '@/domain/randomId'

import { liveState } from './liveState'
import { mainEventsOf } from './mainTimeline'
import { type ReadLookup } from './readLookup'

// MSC3381 (DECISION.md D54): read under both names, sent under the unstable
// ones, which Element reads. Raw content, not the extensible events of the
// SDK: what other clients send varies, and the reading stays here.
export { POLL_END, POLL_RESPONSE, POLL_START }
const TEXT = POLL_TEXT
export const START_TYPES = [POLL_START, 'm.poll.start']
export const RESPONSE_TYPES = [POLL_RESPONSE, 'm.poll.response']
const END_TYPES = [POLL_END, 'm.poll.end']
/** MSC3381 allows 20 answers at most: a poll that sends more shows its first 20 (D632). */
const MAX_ANSWERS = 20

/** A text of MSC1767: a string, `org.matrix.msc1767.text`, or `m.text`. */
function readText(value: unknown): string {
  if (typeof value === 'string') return value
  if (!isRecord(value)) return ''
  const unstable = value[TEXT]
  if (typeof unstable === 'string') return unstable
  const stable = value['m.text']
  if (Array.isArray(stable)) {
    const first: unknown = stable[0]
    if (isRecord(first) && typeof first.body === 'string') return first.body
  }
  return typeof value.body === 'string' ? value.body : ''
}

export function isPollStart(event: MatrixEvent): boolean {
  return START_TYPES.includes(event.getType())
}

type PollStart = Pick<
  Poll,
  'question' | 'answers' | 'maxSelections' | 'isDisclosed' | 'isAnonymous'
>

/** The answers of a poll start that have an id, the first 20 of them. */
function readAnswers(answers: unknown[]): PollAnswer[] {
  return answers
    .filter(isRecord)
    .map((answer): PollAnswer => {
      const id = answer.id ?? answer['m.id']
      return { id: typeof id === 'string' ? id : '', text: readText(answer) }
    })
    .filter(answer => answer.id !== '')
    .slice(0, MAX_ANSWERS)
}

/** The question and answers of a poll start, null when it is not one. */
export function readPollStart(
  content: Record<string, unknown>
): PollStart | null {
  const unstable = content[POLL_START]
  const stable = content['m.poll']
  const start = isRecord(unstable) ? unstable : isRecord(stable) ? stable : null
  if (!start || !Array.isArray(start.answers)) return null
  const answers = readAnswers(start.answers)
  const question = readText(start.question)
  if (question === '' || answers.length === 0) return null
  const kind = start.kind
  return {
    question,
    answers,
    maxSelections:
      typeof start.max_selections === 'number' ? start.max_selections : 1,
    // Hidden only when the sender says so; an unknown kind shows the results
    isDisclosed: kind !== POLL_UNDISCLOSED && kind !== 'm.undisclosed',
    // Shown unless the author asked: a poll of another client shows them
    isAnonymous: start[POLL_ANONYMOUS_KEY] === true
  }
}

/** The answers a response picks, under either name. */
export function readPollAnswers(content: Record<string, unknown>): string[] {
  const unstable = content[POLL_RESPONSE]
  const picked = isRecord(unstable) ? unstable.answers : content['m.selections']
  return Array.isArray(picked)
    ? picked.filter((id): id is string => typeof id === 'string')
    : []
}

/**
 * Whether `userId` may end the poll of `start`: its author, or someone who
 * may delete the messages of others (Element checks the same).
 */
function mayEnd(room: Room, start: MatrixEvent, userId: string): boolean {
  return (
    start.getSender() === userId ||
    liveState(room)?.maySendRedactionForEvent(start, userId) === true
  )
}

/**
 * The poll a start event opens, with the responses and the end the timeline
 * holds; null for any other event.
 *
 * A read of many messages passes its `lookup`; alone, the loaded timeline is
 * scanned.
 */
export function readPoll(
  event: MatrixEvent,
  room: Room,
  userId: string,
  lookup?: ReadLookup
): Poll | null {
  if (!isPollStart(event)) return null
  const start = readPollStart(event.getContent())
  if (!start) return null
  const startId = event.getId()
  const related =
    lookup && startId
      ? lookup.referencesTo(startId)
      : mainEventsOf(room).filter(
          candidate =>
            candidate.isRelation(RelationType.Reference) &&
            candidate.getRelation()?.event_id === startId &&
            !candidate.isRedacted()
        )
  const ends = related.filter(
    candidate =>
      END_TYPES.includes(candidate.getType()) &&
      mayEnd(room, event, candidate.getSender() ?? '')
  )
  const endedAt =
    ends.length > 0 ? Math.min(...ends.map(end => end.getTs())) : null
  const responses = related
    .filter(candidate => RESPONSE_TYPES.includes(candidate.getType()))
    .map(response => ({
      senderId: response.getSender() ?? '',
      answerIds: readPollAnswers(response.getContent()),
      sentAt: response.getTs()
    }))
  return {
    ...start,
    endedAt,
    ...tallyPoll(start, responses, endedAt, userId),
    // The level of the response decides: a vote goes in the clear where only
    // votes are open (D54), encrypted where the user may post (D422)
    canVote:
      endedAt === null &&
      liveState(room)?.maySendEvent(POLL_RESPONSE, userId) === true,
    // Its author alone (D781); the end a moderator sends from another
    // client still counts, as MSC3381 allows
    canEnd: endedAt === null && event.getSender() === userId,
    // As Element: its author, while nobody voted, since the ids change
    canEdit:
      endedAt === null && event.getSender() === userId && responses.length === 0
  }
}

/** The content of a new poll, results shown (Element's form). */
export function buildPollStart(
  question: string,
  answers: readonly string[],
  maxSelections = 1,
  isAnonymous = false,
  makeId: () => string = () => randomId()
): Record<string, unknown> {
  return {
    [POLL_START]: {
      question: { [TEXT]: question, body: question, msgtype: 'm.text' },
      kind: POLL_DISCLOSED,
      max_selections: maxSelections,
      answers: answers.map(text => ({ id: makeId(), [TEXT]: text })),
      ...(isAnonymous && { [POLL_ANONYMOUS_KEY]: true })
    },
    // What a client without polls shows
    [TEXT]: [
      question,
      ...answers.map((answer, index) => `${String(index + 1)}. ${answer}`)
    ].join('\n')
  }
}

/** The edit of a poll start (MSC3381): sent as a poll start that replaces it. */
export function buildPollEdit(
  pollId: string,
  question: string,
  answers: readonly string[],
  maxSelections = 1,
  isAnonymous = false,
  makeId: () => string = () => randomId()
): Record<string, unknown> {
  const content = buildPollStart(
    question,
    answers,
    maxSelections,
    isAnonymous,
    makeId
  )
  return {
    ...content,
    'm.new_content': content,
    'm.relates_to': { rel_type: RelationType.Replace, event_id: pollId }
  }
}

export function buildPollResponse(
  pollId: string,
  answerIds: readonly string[]
): Record<string, unknown> {
  return {
    'm.relates_to': { rel_type: RelationType.Reference, event_id: pollId },
    [POLL_RESPONSE]: { answers: answerIds }
  }
}

export function buildPollEnd(pollId: string): Record<string, unknown> {
  return {
    'm.relates_to': { rel_type: RelationType.Reference, event_id: pollId },
    [POLL_END]: {},
    [TEXT]: 'Ended poll'
  }
}
