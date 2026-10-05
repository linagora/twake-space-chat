import { type ChatRepository } from '@/application/ports/ChatRepository'
import { computeRoomUnread, type UnreadCount } from '@/domain/readState'
import { type Room } from '@/domain/room'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  lastActivityAt: number
}

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

const NOTHING_UNREAD: UnreadCount = { unreadCount: 0, mentionCount: 0 }

/** Every room of the user with its unread count, most recent first. */
export function makeFetchRoomList(deps: {
  chatRepository: ChatRepository
}): FetchRoomList {
  const { chatRepository } = deps

  return async () => {
    const items = await chatRepository.fetchRoomList()
    const entries = await Promise.all(
      items.map(async ({ room, lastActivityAt }): Promise<RoomListEntry> => {
        const [readState, flags] = await Promise.all([
          chatRepository.fetchRoomReadState(room.id),
          chatRepository.fetchRoomFlags(room.id)
        ])
        return {
          room,
          lastActivityAt,
          unread: readState
            ? computeRoomUnread(readState, flags)
            : NOTHING_UNREAD
        }
      })
    )
    return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
  }
}
