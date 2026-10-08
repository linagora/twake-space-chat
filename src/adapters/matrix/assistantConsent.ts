import { type Room } from 'matrix-js-sdk'

import { type AssistantConsent } from '@/domain/assistantConsent'

import { liveState } from './liveState'

/**
 * A request to bring an assistant in (D132), keyed by the user who asks,
 * the assistant in `assistant_id`: the homeserver accepts a key that is a
 * user id from that user only.
 */
export const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
/** The answer of a member, keyed by that member, the assistant in its content. */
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
    event => {
      const content = event.getContent()
      const accepted: unknown = content.accepted
      return typeof accepted === 'boolean' &&
        typeof content.assistant_id === 'string' &&
        event.getStateKey() === event.getSender()
        ? [
            {
              assistantId: content.assistant_id,
              userId: event.getSender() ?? '',
              accepted,
              at: event.getTs()
            }
          ]
        : []
    }
  )
  return { requests, answers }
}
