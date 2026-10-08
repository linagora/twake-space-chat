import { type RoomList } from '@/application/ports/RoomList'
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
  roomList: Pick<
    RoomList,
    'fetchRoomFlags' | 'fetchRoomReadState' | 'fetchSpaceRooms'
  >
}): FetchSpaceRoomSummaries {
  const { roomList } = deps

  return async spaceId => {
    const spaceRooms = await roomList.fetchSpaceRooms(spaceId)
    const rooms = await Promise.all(
      spaceRooms.map(async (room): Promise<RoomSummary> => {
        const { unread } = await readRoomUnread(roomList, room.id)
        return { room, unread }
      })
    )
    return {
      rooms,
      unread: computeTotalUnread(rooms.map(summary => summary.unread))
    }
  }
}
