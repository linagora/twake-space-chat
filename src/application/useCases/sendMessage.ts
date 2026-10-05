import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { normalizeMessageText } from '@/domain/message'
import { type Result } from '@/domain/result'

export type SendMessageUseCaseError = 'empty_message' | SendMessageError

/** `replyToId`: the message this one answers. */
export type SendMessage = (
  roomId: string,
  text: string,
  input: InputMethod,
  replyToId?: string | null
) => Promise<Result<SendMessageUseCaseError>>

export function makeSendMessage(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SendMessage {
  const { chatRepository, analytics } = deps

  return async (roomId, text, input, replyToId = null) => {
    analytics.track({
      name: 'message_sent',
      roomId,
      input,
      isReply: replyToId !== null
    })

    const normalized = normalizeMessageText(text)
    const result: Result<SendMessageUseCaseError> =
      normalized === null
        ? { ok: false, error: 'empty_message' }
        : await chatRepository.saveMessage(roomId, normalized, replyToId)

    analytics.track(
      result.ok
        ? { name: 'message_send_succeeded', roomId }
        : { name: 'message_send_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
