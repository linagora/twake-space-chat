import {
  EventTimeline,
  RelationType,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { tallyPoll, type Poll, type PollAnswer } from '@/domain/poll'

// MSC3381 (DECISION.md D54): read under both names, sent under the unstable
// ones, which Element reads. Raw content, not the extensible events of the
// SDK: what other clients send varies, and the reading stays here.
export const POLL_START = 'org.matrix.msc3381.poll.start'
export const POLL_RESPONSE = 'org.matrix.msc3381.poll.response'
export const POLL_END = 'org.matrix.msc3381.poll.end'
const TEXT = 'org.matrix.msc1767.text'
const START_TYPES = [POLL_START, 'm.poll.start']
const RESPONSE_TYPES = [POLL_RESPONSE, 'm.poll.response']
const END_TYPES = [POLL_END, 'm.poll.end']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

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
  'question' | 'answers' | 'maxSelections' | 'isDisclosed'
>

/** The question and answers of a poll start, null when it is not one. */
export function readPollStart(
  content: Record<string, unknown>
): PollStart | null {
  const unstable = content[POLL_START]
  const stable = content['m.poll']
  const start = isRecord(unstable) ? unstable : isRecord(stable) ? stable : null
  if (!start || !Array.isArray(start.answers)) return null
  const answers = start.answers
    .filter(isRecord)
    .map((answer): PollAnswer => {
      const id = answer.id ?? answer['m.id']
      return { id: typeof id === 'string' ? id : '', text: readText(answer) }
    })
    .filter(answer => answer.id !== '')
  const question = readText(start.question)
  if (question === '' || answers.length === 0) return null
  const kind = start.kind
  return {
    question,
    answers,
    maxSelections:
      typeof start.max_selections === 'number' ? start.max_selections : 1,
    // Hidden only when the sender says so; an unknown kind shows the results
    isDisclosed:
      kind !== 'org.matrix.msc3381.poll.undisclosed' && kind !== 'm.undisclosed'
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
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.maySendRedactionForEvent(start, userId) === true
  )
}

/**
 * The poll a start event opens, with the responses and the end the timeline
 * holds; null for any other event.
 *
 * ponytail: scans the loaded timeline for each poll; an index of the
 * references if rooms hold many polls and long histories
 */
export function readPoll(
  event: MatrixEvent,
  room: Room,
  userId: string
): Poll | null {
  if (!isPollStart(event)) return null
  const start = readPollStart(event.getContent())
  if (!start) return null
  const startId = event.getId()
  const related = room
    .getLiveTimeline()
    .getEvents()
    .filter(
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
    // Votes go out unencrypted, so the level of the response decides (D54)
    canVote:
      endedAt === null &&
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.maySendEvent(POLL_RESPONSE, userId) === true,
    canEnd: endedAt === null && mayEnd(room, event, userId)
  }
}

/** The content of a new poll, one answer, results shown (Element's form). */
export function buildPollStart(
  question: string,
  answers: readonly string[],
  makeId: () => string = () => crypto.randomUUID()
): Record<string, unknown> {
  return {
    [POLL_START]: {
      question: { [TEXT]: question, body: question, msgtype: 'm.text' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: answers.map(text => ({ id: makeId(), [TEXT]: text }))
    },
    // What a client without polls shows
    [TEXT]: [
      question,
      ...answers.map((answer, index) => `${String(index + 1)}. ${answer}`)
    ].join('\n')
  }
}

export function buildPollResponse(
  pollId: string,
  answerId: string
): Record<string, unknown> {
  return {
    'm.relates_to': { rel_type: 'm.reference', event_id: pollId },
    [POLL_RESPONSE]: { answers: [answerId] }
  }
}

export function buildPollEnd(pollId: string): Record<string, unknown> {
  return {
    'm.relates_to': { rel_type: 'm.reference', event_id: pollId },
    [POLL_END]: {},
    [TEXT]: 'Ended poll'
  }
}
