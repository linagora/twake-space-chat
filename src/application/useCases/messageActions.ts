import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type Reaction } from '@/domain/message'
import { type Result } from '@/domain/result'
import { nonBlank } from '@/domain/text'

import { tracked } from './tracked'

export type EditMessageError = 'empty_message' | SendMessageError

export type EditMessage = (
  roomId: string,
  messageId: string,
  text: string,
  input: InputMethod
) => Promise<Result<EditMessageError>>

export function makeEditMessage(deps: {
  chatRepository: Pick<ChatRepository, 'saveEdit'>
  analytics: Analytics
}): EditMessage {
  const { chatRepository, analytics } = deps

  return (roomId, messageId, text, input) =>
    tracked(
      analytics,
      { name: 'message_edited', roomId, input },
      async (): Promise<Result<EditMessageError>> => {
        const normalized = nonBlank(text)
        return normalized === null
          ? { ok: false, error: 'empty_message' }
          : chatRepository.saveEdit(roomId, messageId, normalized)
      },
      errorCode => ({ name: 'message_edit_failed', roomId, errorCode }),
      () => ({ name: 'message_edit_succeeded', roomId })
    )
}

export type RetryMessage = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<Result<SendMessageError>>

/** A message that failed: send it again. */
export function makeRetryMessage(deps: {
  chatRepository: Pick<ChatRepository, 'saveResend'>
  analytics: Analytics
}): RetryMessage {
  const { chatRepository, analytics } = deps
  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'message_retried', roomId, input },
      () => chatRepository.saveResend(roomId, messageId),
      errorCode => ({ name: 'message_send_failed', roomId, errorCode }),
      () => ({ name: 'message_send_succeeded', roomId })
    )
}

/** A message that failed: give it up, it was never sent. */
export function makeDiscardMessage(deps: {
  chatRepository: Pick<ChatRepository, 'saveDiscard'>
  analytics: Analytics
}): RetryMessage {
  const { chatRepository, analytics } = deps
  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'message_discarded', roomId, input },
      () => chatRepository.saveDiscard(roomId, messageId),
      errorCode => ({ name: 'message_discard_failed', roomId, errorCode })
    )
}

/** `own: false`: the message of someone else, deleted as a moderator. */
export type DeleteMessage = (
  roomId: string,
  messageId: string,
  input: InputMethod,
  options?: { own?: boolean; reason?: string }
) => Promise<Result<RoomRequestError>>

export function makeDeleteMessage(deps: {
  chatRepository: Pick<ChatRepository, 'saveRedaction'>
  analytics: Analytics
}): DeleteMessage {
  const { chatRepository, analytics } = deps

  return (roomId, messageId, input, { own = true, reason } = {}) =>
    tracked(
      analytics,
      { name: 'message_deleted', roomId, own, input },
      () => chatRepository.saveRedaction(roomId, messageId, reason),
      errorCode => ({ name: 'message_delete_failed', roomId, errorCode }),
      () => ({ name: 'message_delete_succeeded', roomId })
    )
}

/**
 * Adds the reaction of the user with this key, or takes it back when the
 * user already reacted so: a click on a reaction chip toggles it.
 */
export type ToggleReaction = (
  roomId: string,
  messageId: string,
  key: string,
  current: readonly Reaction[],
  input: InputMethod
) => Promise<Result<SendMessageError>>

export function makeToggleReaction(deps: {
  chatRepository: Pick<ChatRepository, 'saveReaction' | 'saveRedaction'>
  analytics: Analytics
}): ToggleReaction {
  const { chatRepository, analytics } = deps

  return (roomId, messageId, key, current, input) => {
    const ownReactionId =
      current.find(reaction => reaction.key === key)?.ownReactionId ?? null
    return tracked(
      analytics,
      {
        name: 'reaction_toggled',
        roomId,
        input,
        isAdded: ownReactionId === null
      },
      () =>
        ownReactionId
          ? chatRepository.saveRedaction(roomId, ownReactionId)
          : chatRepository.saveReaction(roomId, messageId, key),
      errorCode => ({ name: 'reaction_toggle_failed', roomId, errorCode }),
      () => ({ name: 'reaction_toggle_succeeded', roomId })
    )
  }
}
