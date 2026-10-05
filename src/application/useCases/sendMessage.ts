import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { keepPresentMentions, type Mention } from '@/domain/mention'
import { normalizeMessageText } from '@/domain/message'
import { type Result } from '@/domain/result'

export type SendMessageUseCaseError = 'empty_message' | SendMessageError

/**
 * `replyToId`: the message this one answers. `mentions`: the people picked
 * while writing; only those the text still names are notified.
 */
export type SendMessage = (
  roomId: string,
  text: string,
  input: InputMethod,
  replyToId?: string | null,
  mentions?: readonly Mention[]
) => Promise<Result<SendMessageUseCaseError>>

export function makeSendMessage(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SendMessage {
  const { chatRepository, analytics } = deps

  return async (roomId, text, input, replyToId = null, mentions = []) => {
    const normalized = normalizeMessageText(text)
    const named = keepPresentMentions(normalized ?? '', mentions)
    analytics.track({
      name: 'message_sent',
      roomId,
      input,
      isReply: replyToId !== null,
      mentionCount: named.length
    })

    const result: Result<SendMessageUseCaseError> =
      normalized === null
        ? { ok: false, error: 'empty_message' }
        : await chatRepository.saveMessage(roomId, normalized, replyToId, named)

    analytics.track(
      result.ok
        ? { name: 'message_send_succeeded', roomId }
        : { name: 'message_send_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
