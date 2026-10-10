import { type Room } from 'matrix-js-sdk'

import { type AssistantConsent } from '@/domain/assistantConsent'

import { liveState } from './liveState'

/**
 * A request to bring an assistant in (D132), keyed by the user who asks,
 * the assistant in `assistant_id`: the homeserver accepts a key that is a
 * user id from that user only.
 */
export const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
/** The answer of a member, keyed by that member, the assistants in its content. */
export const ASSISTANT_CONSENT_TYPE = 'app.twake.chat.assistant_consent'

/**
 * The answers of one consent event: one per assistant, so that a yes to one
 * assistant never withdraws another (the harness reads the same map). The
 * older content held a single answer, `{assistant_id, accepted, ts}`; a
 * client that has not written the map yet still sends, and is read, that way.
 */
function readAnswers(
  content: Record<string, unknown>,
  userId: string,
  at: number
): { assistantId: string; userId: string; accepted: boolean; at: number }[] {
  const answers = content.answers
  if (answers && typeof answers === 'object' && !Array.isArray(answers)) {
    return Object.entries(answers).flatMap(([assistantId, value]) => {
      if (!value || typeof value !== 'object') return []
      const accepted: unknown = (value as Record<string, unknown>).accepted
      const ts: unknown = (value as Record<string, unknown>).ts
      return typeof accepted === 'boolean'
        ? [
            {
              assistantId,
              userId,
              accepted,
              at: typeof ts === 'number' ? ts : at
            }
          ]
        : []
    })
  }
  const accepted: unknown = content.accepted
  return typeof accepted === 'boolean' &&
    typeof content.assistant_id === 'string'
    ? [{ assistantId: content.assistant_id, userId, accepted, at }]
    : []
}

/**
 * The content of a member's consent event once they answer for one assistant:
 * the answer merged into their own, so that a yes to one assistant keeps the
 * others. The homeserver keeps one state event per sender, so the merge has to
 * happen here, on the whole map, not answer by answer. The older
 * `{assistant_id, accepted, ts}` shape is written too, with the answer just
 * given, so a reader that has not learned the map (an older harness image
 * during the rollout) still reads the latest answer.
 */
export function mergeAssistantAnswer(
  current: Record<string, unknown> | undefined,
  assistantId: string,
  accepted: boolean,
  ts: number
): Record<string, unknown> {
  const previous = current?.answers
  const answers =
    previous && typeof previous === 'object' && !Array.isArray(previous)
      ? { ...(previous as Record<string, unknown>) }
      : {}
  // A member answering from an older client wrote a single answer; keep it
  if (
    typeof current?.assistant_id === 'string' &&
    typeof current.accepted === 'boolean'
  ) {
    answers[current.assistant_id] = {
      accepted: current.accepted,
      ts: typeof current.ts === 'number' ? current.ts : ts
    }
  }
  answers[assistantId] = { accepted, ts }
  return { answers, assistant_id: assistantId, accepted, ts }
}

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
        ? readAnswers(
            event.getContent(),
            event.getSender() ?? '',
            event.getTs()
          )
        : []
  )
  return { requests, answers }
}
