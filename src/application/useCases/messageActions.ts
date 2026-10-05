import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveRedactionError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { normalizeMessageText, type Reaction } from '@/domain/message'
import { type Result } from '@/domain/result'

export type EditMessageError = 'empty_message' | SendMessageError

export type EditMessage = (
  roomId: string,
  messageId: string,
  text: string,
  input: InputMethod
) => Promise<Result<EditMessageError>>

export function makeEditMessage(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): EditMessage {
  const { chatRepository, analytics } = deps

  return async (roomId, messageId, text, input) => {
    analytics.track({ name: 'message_edited', roomId, input })
    const normalized = normalizeMessageText(text)
    const result: Result<EditMessageError> =
      normalized === null
        ? { ok: false, error: 'empty_message' }
        : await chatRepository.saveEdit(roomId, messageId, normalized)
    analytics.track(
      result.ok
        ? { name: 'message_edit_succeeded', roomId }
        : { name: 'message_edit_failed', roomId, errorCode: result.error }
    )
    return result
  }
}

export type DeleteMessage = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

export function makeDeleteMessage(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): DeleteMessage {
  const { chatRepository, analytics } = deps

  return async (roomId, messageId, input) => {
    analytics.track({ name: 'message_deleted', roomId, input })
    const result = await chatRepository.saveRedaction(roomId, messageId)
    analytics.track(
      result.ok
        ? { name: 'message_delete_succeeded', roomId }
        : { name: 'message_delete_failed', roomId, errorCode: result.error }
    )
    return result
  }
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
  chatRepository: ChatRepository
  analytics: Analytics
}): ToggleReaction {
  const { chatRepository, analytics } = deps

  return async (roomId, messageId, key, current, input) => {
    const ownReactionId =
      current.find(reaction => reaction.key === key)?.ownReactionId ?? null
    analytics.track({
      name: 'reaction_toggled',
      roomId,
      input,
      isAdded: ownReactionId === null
    })
    const result = ownReactionId
      ? await chatRepository.saveRedaction(roomId, ownReactionId)
      : await chatRepository.saveReaction(roomId, messageId, key)
    analytics.track(
      result.ok
        ? { name: 'reaction_toggle_succeeded', roomId }
        : { name: 'reaction_toggle_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
