import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveReadReceiptsError,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { computeReceiptTargets } from '@/domain/readState'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type MarkRoomAsUnread = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** « Mark as unread »: the room shows unread until it is opened again. */
export function makeMarkRoomAsUnread(deps: {
  roomList: Pick<RoomList, 'saveMarkedUnread'>
  analytics: Analytics
}): MarkRoomAsUnread {
  const { roomList, analytics } = deps

  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'room_marked_unread', roomId, input },
      () => roomList.saveMarkedUnread(roomId, true),
      errorCode => ({ name: 'room_marked_unread_failed', roomId, errorCode })
    )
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
  chatRepository: Pick<ChatRepository, 'saveReadReceipts'>
  roomList: Pick<
    RoomList,
    'fetchRoomFlags' | 'fetchRoomReadState' | 'saveMarkedUnread'
  >
  analytics: Analytics
}): MarkRoomAsRead {
  const { chatRepository, roomList, analytics } = deps

  return async (roomId, input) => {
    analytics.track({ name: 'room_marked_read', roomId, input })

    const readState = await roomList.fetchRoomReadState(roomId)
    if (!readState) {
      analytics.track({
        name: 'room_marked_read_failed',
        roomId,
        errorCode: 'room_not_found'
      })
      return { ok: false, error: 'room_not_found' }
    }

    // Opening a room marked unread is reading it
    const flags = await roomList.fetchRoomFlags(roomId)
    if (flags.isMarkedUnread) {
      await roomList.saveMarkedUnread(roomId, false)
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

export type MarkSpaceAsRead = (
  spaceId: string,
  input: InputMethod
) => Promise<void>

/** The space and every room of it the user is in, read at once. */
export function makeMarkSpaceAsRead(deps: {
  roomList: Pick<RoomList, 'fetchSpaceRooms'>
  analytics: Analytics
  markRoomAsRead: MarkRoomAsRead
}): MarkSpaceAsRead {
  const { roomList, analytics, markRoomAsRead } = deps
  return async (spaceId, input) => {
    const rooms = await roomList.fetchSpaceRooms(spaceId)
    analytics.track({
      name: 'space_marked_read',
      roomId: spaceId,
      roomCount: rooms.length,
      input
    })
    await Promise.all(
      [spaceId, ...rooms.map(room => room.id)].map(roomId =>
        markRoomAsRead(roomId, input)
      )
    )
  }
}
