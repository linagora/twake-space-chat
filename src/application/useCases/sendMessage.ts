import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type SendMessageError } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { prepareOutgoing, type BotCommand } from '@/domain/botCommand'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { isRoomMention, type Mention } from '@/domain/mention'

export type SendMessageUseCaseError =
  'empty_message' | 'unknown_command' | SendMessageError

/** `unsentId`: the message the timeline keeps as not sent, to send again. */
export type SendMessageUseCaseResult =
  | { ok: true; eventId: string }
  | { ok: false; error: SendMessageUseCaseError; unsentId?: string }

export interface SendMessageOptions {
  input: InputMethod
  /** The message this one answers. */
  replyToId?: string | null
  /** The people picked while writing; only those the text still names are notified. */
  mentions?: readonly Mention[]
  /** Those of the bots of the room; a text that starts with one goes out as a command for its bot. */
  commands?: readonly BotCommand[]
  /** « Send without sound »: the message is marked so that no sound plays for it. */
  isSilent?: boolean
  /** The meeting of Twake Calendar the text announces (D769). */
  meeting?: AnnouncedMeeting
}

export type SendMessage = (
  roomId: string,
  text: string,
  options: SendMessageOptions
) => Promise<SendMessageUseCaseResult>

export function makeSendMessage(deps: {
  messageSender: Pick<MessageSender, 'saveMessage'>
  analytics: Analytics
}): SendMessage {
  const { messageSender, analytics } = deps

  return async (
    roomId,
    text,
    {
      input,
      replyToId = null,
      mentions = [],
      commands = [],
      isSilent = false,
      meeting
    }
  ) => {
    const outgoing = prepareOutgoing(text, mentions, commands)
    analytics.track({
      name: 'message_sent',
      roomId,
      input,
      isReply: replyToId !== null,
      mentionCount: outgoing.mentions.filter(m => !isRoomMention(m)).length,
      isBotCommand: outgoing.command !== null,
      ...(isSilent ? { isSilent } : {})
    })

    const result: SendMessageUseCaseResult = outgoing.error
      ? { ok: false, error: outgoing.error }
      : await messageSender.saveMessage(roomId, outgoing.text, {
          replyToId,
          mentions: outgoing.mentions,
          command: outgoing.command,
          isEmote: outgoing.isEmote,
          ...(isSilent ? { isSilent } : {}),
          ...(meeting ? { meeting } : {})
        })

    analytics.track(
      result.ok
        ? { name: 'message_send_succeeded', roomId }
        : { name: 'message_send_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
