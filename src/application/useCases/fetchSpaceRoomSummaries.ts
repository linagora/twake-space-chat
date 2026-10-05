import { type ChatRepository } from '@/application/ports/ChatRepository'
import {
  computeRoomUnread,
  computeTotalUnread,
  type UnreadCount
} from '@/domain/readState'
import { type Room } from '@/domain/room'

export interface RoomSummary {
  room: Room
  unread: UnreadCount
}

export interface SpaceRoomSummaries {
  rooms: readonly RoomSummary[]
  /** What the space itself shows: the sum of its rooms. */
  unread: UnreadCount
}

export type FetchSpaceRoomSummaries = (
  spaceId: string
) => Promise<SpaceRoomSummaries>

const NOTHING_UNREAD: UnreadCount = { unreadCount: 0, mentionCount: 0 }

export function makeFetchSpaceRoomSummaries(deps: {
  chatRepository: ChatRepository
}): FetchSpaceRoomSummaries {
  const { chatRepository } = deps

  return async spaceId => {
    const spaceRooms = await chatRepository.fetchSpaceRooms(spaceId)
    const rooms = await Promise.all(
      spaceRooms.map(async (room): Promise<RoomSummary> => {
        const [readState, flags] = await Promise.all([
          chatRepository.fetchRoomReadState(room.id),
          chatRepository.fetchRoomFlags(room.id)
        ])
        return {
          room,
          unread: readState
            ? computeRoomUnread(readState, flags)
            : NOTHING_UNREAD
        }
      })
    )
    return {
      rooms,
      unread: computeTotalUnread(rooms.map(summary => summary.unread))
    }
  }
}
