import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type SendMessageError } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'

import { tracked } from './tracked'

export type MoveToThreadResult =
  | { ok: true; threadId: string }
  | {
      ok: false
      error: SendMessageError | 'cannot_thread' | 'original_kept'
      /** Set when the copy is in the thread but the original stays. */
      threadId?: string
    }

export type MoveToThread = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<MoveToThreadResult>

/**
 * Moves a reply into the thread of the message it quotes: a copy there, then
 * the original deleted. A failed copy deletes nothing.
 */
export function makeMoveToThread(deps: {
  messageSender: Pick<MessageSender, 'saveCopyToThread' | 'saveRedaction'>
  analytics: Analytics
}): MoveToThread {
  const { messageSender, analytics } = deps

  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'message_moved_to_thread', roomId, input },
      async (): Promise<MoveToThreadResult> => {
        const copy = await messageSender.saveCopyToThread(roomId, messageId)
        if (!copy.ok) return copy
        const deleted = await messageSender.saveRedaction(roomId, messageId)
        return deleted.ok
          ? copy
          : { ok: false, error: 'original_kept', threadId: copy.threadId }
      },
      errorCode => ({
        name: 'message_move_to_thread_failed',
        roomId,
        errorCode
      })
    )
}
