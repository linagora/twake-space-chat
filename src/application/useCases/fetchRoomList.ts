import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomListCache } from '@/application/ports/RoomListCache'
import { computeRoomUnread, type UnreadCount } from '@/domain/readState'
import { type Room } from '@/domain/room'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  lastActivityAt: number
}

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

const NOTHING_UNREAD: UnreadCount = { unreadCount: 0, mentionCount: 0 }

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
        unread: readState ? computeRoomUnread(readState, flags) : NOTHING_UNREAD
      }
    })
  )
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
