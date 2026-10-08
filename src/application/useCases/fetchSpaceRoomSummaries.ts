import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { computeTotalUnread, type UnreadCount } from '@/domain/readState'

import { readRoomUnread } from './readRoomUnread'

export type RoomSummary = Pick<RoomListEntry, 'room' | 'unread'>

export interface SpaceRoomSummaries {
  rooms: readonly RoomSummary[]
  /** What the space itself shows: the sum of its rooms. */
  unread: UnreadCount
}

export type FetchSpaceRoomSummaries = (
  spaceId: string
) => Promise<SpaceRoomSummaries>

export function makeFetchSpaceRoomSummaries(deps: {
  chatRepository: Pick<
    ChatRepository,
    'fetchRoomFlags' | 'fetchRoomReadState' | 'fetchSpaceRooms'
  >
}): FetchSpaceRoomSummaries {
  const { chatRepository } = deps

  return async spaceId => {
    const spaceRooms = await chatRepository.fetchSpaceRooms(spaceId)
    const rooms = await Promise.all(
      spaceRooms.map(async (room): Promise<RoomSummary> => {
        const { unread } = await readRoomUnread(chatRepository, room.id)
        return { room, unread }
      })
    )
    return {
      rooms,
      unread: computeTotalUnread(rooms.map(summary => summary.unread))
    }
  }
}
