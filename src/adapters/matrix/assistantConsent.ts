import { type Room } from 'matrix-js-sdk'

import {
  type AssistantAnswer,
  type AssistantConsent
} from '@/domain/assistantConsent'
import {
  ASSISTANT_CONSENT_TYPE,
  ASSISTANT_REQUEST_TYPE,
  type AssistantConsentContent
} from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { liveState } from './liveState'

export { ASSISTANT_CONSENT_TYPE, ASSISTANT_REQUEST_TYPE }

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

export type StoredAnswer = Omit<AssistantAnswer, 'userId'>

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

export function buildAnswerContent(
  previous: readonly StoredAnswer[],
  assistantId: string,
  accepted: boolean,
  now: number
): AssistantConsentContent {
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
