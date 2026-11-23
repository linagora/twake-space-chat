import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Mention } from '@/domain/mention'
import { bareEmoji, type Reaction } from '@/domain/message'
import { type Result } from '@/domain/result'
import { nonBlank } from '@/domain/text'

import { tracked } from './tracked'

export type EditMessageError = 'empty_message' | SendMessageError

export type EditMessage = (
  roomId: string,
  messageId: string,
  text: string,
  input: InputMethod,
  // The caption of an attachment may be emptied
  allowEmpty?: boolean,
  // The people and rooms picked while correcting
  mentions?: readonly Mention[]
) => Promise<Result<EditMessageError>>

export function makeEditMessage(deps: {
  messageSender: Pick<MessageSender, 'saveEdit'>
  analytics: Analytics
}): EditMessage {
  const { messageSender, analytics } = deps

  return (roomId, messageId, text, input, allowEmpty = false, mentions = []) =>
    tracked(
      analytics,
      { name: 'message_edited', roomId, input },
      async (): Promise<Result<EditMessageError>> => {
        const normalized = nonBlank(text)
        return normalized === null && !allowEmpty
          ? { ok: false, error: 'empty_message' }
          : messageSender.saveEdit(
              roomId,
              messageId,
              normalized ?? '',
              mentions
            )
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
  messageSender: Pick<MessageSender, 'saveResend'>
  analytics: Analytics
}): RetryMessage {
  const { messageSender, analytics } = deps
  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'message_retried', roomId, input },
      () => messageSender.saveResend(roomId, messageId),
      errorCode => ({ name: 'message_send_failed', roomId, errorCode }),
      () => ({ name: 'message_send_succeeded', roomId })
    )
}

/** A message that failed: give it up, it was never sent. */
export function makeDiscardMessage(deps: {
  messageSender: Pick<MessageSender, 'saveDiscard'>
  analytics: Analytics
}): RetryMessage {
  const { messageSender, analytics } = deps
  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'message_discarded', roomId, input },
      () => messageSender.saveDiscard(roomId, messageId),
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
  messageSender: Pick<MessageSender, 'saveRedaction'>
  analytics: Analytics
}): DeleteMessage {
  const { messageSender, analytics } = deps

  return (roomId, messageId, input, { own = true, reason } = {}) =>
    tracked(
      analytics,
      { name: 'message_deleted', roomId, own, input },
      () => messageSender.saveRedaction(roomId, messageId, reason),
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
  messageSender: Pick<MessageSender, 'saveReaction' | 'saveRedaction'>
  analytics: Analytics
}): ToggleReaction {
  const { messageSender, analytics } = deps

  return (roomId, messageId, key, current, input) => {
    // The chip already there, whichever way its emoji is spelled
    const spellings = current.filter(
      reaction => bareEmoji(reaction.key) === bareEmoji(key)
    )
    const same = spellings.find(r => r.ownReactionId) ?? spellings[0]
    const ownReactionId = same?.ownReactionId ?? null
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
          ? messageSender.saveRedaction(roomId, ownReactionId)
          : messageSender.saveReaction(roomId, messageId, same?.key ?? key),
      errorCode => ({ name: 'reaction_toggle_failed', roomId, errorCode }),
      () => ({ name: 'reaction_toggle_succeeded', roomId })
    )
  }
}
