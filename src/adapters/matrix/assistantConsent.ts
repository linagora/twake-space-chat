import { type Room } from 'matrix-js-sdk'

import {
  type AssistantAnswer,
  type AssistantConsent
} from '@/domain/assistantConsent'
import { isRecord } from '@/domain/json'

import { liveState } from './liveState'

/**
 * A request to bring an assistant in (D132), keyed by the user who asks,
 * the assistant in `assistant_id`: the homeserver accepts a key that is a
 * user id from that user only.
 */
export const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
/**
 * The answers of a member, keyed by that member: one per assistant in
 * `answers`, so that a yes to one assistant never takes back the yes to
 * another (D156). The fields of a single answer (`assistant_id`,
 * `accepted`, `ts`) are still written for the harness of before, and read
 * when `answers` is missing.
 */
export const ASSISTANT_CONSENT_TYPE = 'app.twake.chat.assistant_consent'

/** The requests still standing and the answers, with who sent them and when. */
export function readAssistantConsent(room: Room): AssistantConsent {
  const state = liveState(room)
  const requests = (
    state?.getStateEvents(ASSISTANT_REQUEST_TYPE) ?? []
  ).flatMap(event => {
    const content = event.getContent()
    return content.requested === true &&
      typeof content.assistant_id === 'string' &&
      event.getStateKey() === event.getSender()
      ? [
          {
            assistantId: content.assistant_id,
            requesterId: event.getSender() ?? '',
            at: event.getTs()
          }
        ]
      : []
  })
  const answers = (state?.getStateEvents(ASSISTANT_CONSENT_TYPE) ?? []).flatMap(
    event =>
      event.getStateKey() === event.getSender()
        ? readAnswers(event.getContent(), event.getTs()).map(answer => ({
            ...answer,
            userId: event.getSender() ?? ''
          }))
        : []
  )
  return { requests, answers }
}

/** An answer of a member, as `answers` or the single answer of before hold it. */
export type StoredAnswer = Omit<AssistantAnswer, 'userId'>

/**
 * The answers of one `app.twake.chat.assistant_consent` content, read as the
 * harness reads them. An entry of `answers` is dated by its `ts`, never later
 * than the event: its sender can only date it earlier, which only loses their
 * own yes. An entry without `ts` is the answer just given: its event dates it.
 */
export function readAnswers(
  content: Record<string, unknown>,
  eventTs: number
): StoredAnswer[] {
  const map = content.answers
  if (isRecord(map)) {
    return Object.entries(map).flatMap(([assistantId, entry]) =>
      isRecord(entry) && typeof entry.accepted === 'boolean'
        ? [
            {
              assistantId,
              accepted: entry.accepted,
              at:
                typeof entry.ts === 'number'
                  ? Math.min(entry.ts, eventTs)
                  : eventTs
            }
          ]
        : []
    )
  }
  return typeof content.accepted === 'boolean' &&
    typeof content.assistant_id === 'string'
    ? [
        {
          assistantId: content.assistant_id,
          accepted: content.accepted,
          at: eventTs
        }
      ]
    : []
}

/**
 * The content of the user's answer to this assistant, their other answers
 * kept with their dates. The answer has no `ts`: the server dates it by its
 * event, whatever the clock of the device. `now` only makes each content a
 * new one: the homeserver keeps the former event when the content is the same.
 */
export function buildAnswerContent(
  previous: readonly StoredAnswer[],
  assistantId: string,
  accepted: boolean,
  now: number
): Record<string, unknown> {
  // Own keys only: `answers[key] = …` would read `__proto__` as the prototype
  const kept = Object.fromEntries(
    previous.map(
      answer =>
        [
          answer.assistantId,
          { accepted: answer.accepted, ts: answer.at }
        ] as const
    )
  )
  return {
    answers: { ...kept, [assistantId]: { accepted } },
    assistant_id: assistantId,
    accepted,
    ts: now
  }
}
