import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomListCache } from '@/application/ports/RoomListCache'
import {
  computeRoomUnread,
  emptyReadState,
  type UnreadCount
} from '@/domain/readState'
import { type Room } from '@/domain/room'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  lastActivityAt: number
}

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

/**
 * Every room of the user with its unread count, most recent first. Before
 * the first sync answers, the list kept by the last session (if any).
 */
export function makeFetchRoomList(deps: {
  chatRepository: ChatRepository
  roomListCache?: RoomListCache
}): FetchRoomList {
  const { chatRepository, roomListCache } = deps

  return async () => {
    const entries = await readRoomList(chatRepository)
    if ((await chatRepository.fetchSyncState()) === 'initial') {
      return entries.length > 0 ? entries : (roomListCache?.read() ?? [])
    }
    // ponytail: written on each refresh; throttle if the storage shows up
    // in the profiles of large accounts
    roomListCache?.write(entries)
    return entries
  }
}

async function readRoomList(
  chatRepository: ChatRepository
): Promise<RoomListEntry[]> {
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
        // Marked unread counts even before the sync brings the read state
        unread: computeRoomUnread(readState ?? emptyReadState(room.id), flags)
      }
    })
  )
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
