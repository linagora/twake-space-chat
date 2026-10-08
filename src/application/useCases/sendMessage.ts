import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { prepareOutgoing, type BotCommand } from '@/domain/botCommand'
import { type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'

export type SendMessageUseCaseError =
  'empty_message' | 'unknown_command' | SendMessageError

/**
 * `replyToId`: the message this one answers. `mentions`: the people picked
 * while writing; only those the text still names are notified. `commands`:
 * those of the bots of the room; a text that starts with one goes out as a
 * command for its bot.
 */
export type SendMessage = (
  roomId: string,
  text: string,
  input: InputMethod,
  replyToId?: string | null,
  mentions?: readonly Mention[],
  commands?: readonly BotCommand[]
) => Promise<Result<SendMessageUseCaseError>>

export function makeSendMessage(deps: {
  chatRepository: Pick<ChatRepository, 'saveMessage'>
  analytics: Analytics
}): SendMessage {
  const { chatRepository, analytics } = deps

  return async (
    roomId,
    text,
    input,
    replyToId = null,
    mentions = [],
    commands = []
  ) => {
    const outgoing = prepareOutgoing(text, mentions, commands)
    analytics.track({
      name: 'message_sent',
      roomId,
      input,
      isReply: replyToId !== null,
      mentionCount: outgoing.mentions.length,
      isBotCommand: outgoing.command !== null
    })

    const result: Result<SendMessageUseCaseError> = outgoing.error
      ? { ok: false, error: outgoing.error }
      : await chatRepository.saveMessage(
          roomId,
          outgoing.text,
          replyToId,
          outgoing.mentions,
          outgoing.command,
          outgoing.isEmote
        )

    analytics.track(
      result.ok
        ? { name: 'message_send_succeeded', roomId }
        : { name: 'message_send_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
