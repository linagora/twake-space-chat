import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveReadReceiptsError,
  type SaveRoomMuteError
} from '@/application/ports/ChatRepository'
import { computeReceiptTargets } from '@/domain/readState'
import { type Result } from '@/domain/result'

export type MarkRoomAsUnread = (
  roomId: string,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

/** « Mark as unread »: the room shows unread until it is opened again. */
export function makeMarkRoomAsUnread(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): MarkRoomAsUnread {
  const { chatRepository, analytics } = deps

  return async (roomId, input) => {
    analytics.track({ name: 'room_marked_unread', roomId, input })
    const result = await chatRepository.saveMarkedUnread(roomId, true)
    if (!result.ok) {
      analytics.track({
        name: 'room_marked_unread_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type MarkRoomAsReadError = 'room_not_found' | SaveReadReceiptsError

export type MarkRoomAsRead = (
  roomId: string,
  input: InputMethod
) => Promise<Result<MarkRoomAsReadError>>

/**
 * Marks the main timeline and every unread thread of the room as read, so
 * that no unread counter stays behind.
 */
export function makeMarkRoomAsRead(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): MarkRoomAsRead {
  const { chatRepository, analytics } = deps

  return async (roomId, input) => {
    analytics.track({ name: 'room_marked_read', roomId, input })

    const readState = await chatRepository.fetchRoomReadState(roomId)
    if (!readState) {
      analytics.track({
        name: 'room_marked_read_failed',
        roomId,
        errorCode: 'room_not_found'
      })
      return { ok: false, error: 'room_not_found' }
    }

    // Opening a room marked unread is reading it
    const flags = await chatRepository.fetchRoomFlags(roomId)
    if (flags.isMarkedUnread) {
      await chatRepository.saveMarkedUnread(roomId, false)
    }

    const targets = computeReceiptTargets(readState)
    const result: Result<SaveReadReceiptsError> =
      targets.length > 0
        ? await chatRepository.saveReadReceipts(roomId, targets)
        : { ok: true }

    analytics.track(
      result.ok
        ? {
            name: 'room_marked_read_succeeded',
            roomId,
            receiptCount: targets.length
          }
        : { name: 'room_marked_read_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
