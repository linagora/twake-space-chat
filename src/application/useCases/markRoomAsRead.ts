import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveReadReceiptsError,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import {
  chooseReceiptEvent,
  computeReceiptTargets,
  isUnread,
  MAIN_TIMELINE
} from '@/domain/readState'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type MarkRoomAsUnread = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** « Mark as unread »: the room shows unread until it is opened again (`makeReadOnScreen`). */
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

    // Read whole: no mark « unread » stays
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

/** What a timeline shows: its messages from others, and the last on screen. */
export interface ShownTimeline {
  /** `MAIN_TIMELINE` or the id of the thread root event. */
  threadId: string
  shownId: string | null
  /** Oldest first, what the user wrote left out. */
  orderedIds: readonly string[]
  /** Its last message is on screen, whoever wrote it. */
  isAtEnd: boolean
  /** The first time it shows since it opened. */
  isOpening: boolean
}

export type ReadOnScreen = (
  roomId: string,
  shown: ShownTimeline
) => Promise<Result<MarkRoomAsReadError>>

/**
 * The user was shown a timeline up to a message: reads that timeline up to it,
 * never further and never back (the spec: « read up to »). At its end, up to
 * its latest event, which may be no message: a request of an assistant (D268).
 * A mark « unread » goes as the room opens, as the spec asks.
 */
export function makeReadOnScreen(deps: {
  chatRepository: Pick<ChatRepository, 'saveReadReceipts'>
  roomList: Pick<
    RoomList,
    'fetchRoomFlags' | 'fetchRoomReadState' | 'saveMarkedUnread'
  >
  analytics: Analytics
}): ReadOnScreen {
  const { chatRepository, roomList, analytics } = deps

  return async (
    roomId,
    { threadId, shownId, orderedIds, isAtEnd, isOpening }
  ) => {
    const readState = await roomList.fetchRoomReadState(roomId)
    if (!readState) return { ok: false, error: 'room_not_found' }

    const isMain = threadId === MAIN_TIMELINE
    if (isMain && isOpening) {
      const flags = await roomList.fetchRoomFlags(roomId)
      if (flags.isMarkedUnread) await roomList.saveMarkedUnread(roomId, false)
    }

    const timeline = isMain
      ? readState.main
      : readState.threads.find(thread => thread.threadId === threadId)
    if (!timeline) return { ok: true }
    const eventId =
      isAtEnd && isUnread(timeline)
        ? timeline.latestEventId
        : chooseReceiptEvent(
            orderedIds,
            timeline.unreadCount - (timeline.requestCount ?? 0),
            shownId
          )
    if (eventId === null) return { ok: true }

    analytics.track({ name: 'room_marked_read', roomId, input: 'pointer' })
    const result = await chatRepository.saveReadReceipts(roomId, [
      { threadId, eventId }
    ])
    analytics.track(
      result.ok
        ? { name: 'room_marked_read_succeeded', roomId, receiptCount: 1 }
        : { name: 'room_marked_read_failed', roomId, errorCode: result.error }
    )
    return result
  }
}

export type MarkSpaceAsRead = (
  spaceId: string,
  input: InputMethod
) => Promise<Result<MarkRoomAsReadError>>

/**
 * The space and every room of it the user is in, those of its sub-spaces
 * too, read at once.
 */
export function makeMarkSpaceAsRead(deps: {
  roomList: Pick<RoomList, 'fetchSpaceRooms'>
  analytics: Analytics
  markRoomAsRead: MarkRoomAsRead
}): MarkSpaceAsRead {
  const { roomList, analytics, markRoomAsRead } = deps
  return async (spaceId, input) => {
    const roomIds = new Set([spaceId])
    // A space may list one of its ancestors: each room is read once
    for (const id of roomIds) {
      for (const room of await roomList.fetchSpaceRooms(id)) {
        roomIds.add(room.id)
      }
    }
    analytics.track({
      name: 'space_marked_read',
      roomId: spaceId,
      roomCount: roomIds.size - 1,
      input
    })
    const results = await Promise.all(
      [...roomIds].map(roomId => markRoomAsRead(roomId, input))
    )
    return results.find(result => !result.ok) ?? { ok: true }
  }
}
