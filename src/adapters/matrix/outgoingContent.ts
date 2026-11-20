import { type MatrixClient } from 'matrix-js-sdk'

import { type OutgoingMessageOptions } from '@/application/ports/ChatRepository'
import { MEETING_KEY, SILENT_KEY } from '@/domain/extensions'
import { toMeetingContent } from '@/domain/meeting'

import { buildCommandContent } from './botCommands'
import { buildTextContent, mentionRepliedAuthor } from './mentionContent'

/**
 * The content of a text message as the user sends it: sent now or scheduled
 * (#1185), it is the same, so the two never drift apart.
 */
export function buildOutgoingContent(
  client: MatrixClient,
  roomId: string,
  text: string,
  options: OutgoingMessageOptions = {}
): Record<string, unknown> {
  const { replyToId, mentions, command, isEmote, isSilent, meeting } = options
  const author = replyToId
    ? client.getRoom(roomId)?.findEventById(replyToId)?.getSender()
    : undefined
  return {
    ...mentionRepliedAuthor(
      buildTextContent(text, mentions ?? [], isEmote),
      author,
      client.getUserId()
    ),
    ...(command ? buildCommandContent(text, command) : {}),
    // Custom key, no push rule of the server (D418, D714)
    ...(isSilent ? { [SILENT_KEY]: true } : {}),
    ...(meeting ? { [MEETING_KEY]: toMeetingContent(meeting) } : {}),
    // No fallback quote in the body: removed from the spec in v1.13
    ...(replyToId
      ? { 'm.relates_to': { 'm.in_reply_to': { event_id: replyToId } } }
      : {})
  }
}
