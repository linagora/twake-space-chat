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
  input: InputMethod,
  threadId?: string
) => Promise<MoveToThreadResult>

/**
 * Moves a message of the user into the thread `threadId` the user chose, or,
 * without one, a reply into the thread of the message it quotes: a copy
 * there, then the original deleted. A failed copy deletes nothing. A second call while the
 * move of that message runs joins it (one copy, one event), since the item
 * stays offered until the deletion lands.
 */
export function makeMoveToThread(deps: {
  messageSender: Pick<MessageSender, 'saveCopyToThread' | 'saveRedaction'>
  analytics: Analytics
}): MoveToThread {
  const { messageSender, analytics } = deps
  const running = new Map<string, Promise<MoveToThreadResult>>()

  const move = (
    roomId: string,
    messageId: string,
    input: InputMethod,
    threadId?: string
  ): Promise<MoveToThreadResult> =>
    tracked(
      analytics,
      { name: 'message_moved_to_thread', roomId, input },
      async (): Promise<MoveToThreadResult> => {
        const copy = await messageSender.saveCopyToThread(
          roomId,
          messageId,
          threadId
        )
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

  return (roomId, messageId, input, threadId) => {
    const key = `${roomId}\u0000${messageId}`
    const current = running.get(key)
    if (current) return current
    const started = move(roomId, messageId, input, threadId).finally(() => {
      running.delete(key)
    })
    running.set(key, started)
    return started
  }
}
