import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import {
  type RoomListCache,
  type RoomListEntry
} from '@/application/ports/RoomListCache'

import { readRoomUnread } from './readRoomUnread'

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

/**
 * Every room of the user with its unread count, most recent first. Before
 * the first sync answers, the list kept by the last session (if any).
 */
export function makeFetchRoomList(deps: {
  chatRepository: Pick<ChatRepository, 'fetchSyncState'>
  roomList: Pick<
    RoomList,
    'fetchRoomFlags' | 'fetchRoomList' | 'fetchRoomReadState'
  >
  roomListCache?: RoomListCache
}): FetchRoomList {
  const { chatRepository, roomList, roomListCache } = deps

  return async () => {
    const entries = await readRoomList(roomList)
    if ((await chatRepository.fetchSyncState()) === 'initial') {
      return entries.length > 0 ? entries : (roomListCache?.read() ?? [])
    }
    // ponytail: written on each refresh; throttle if the storage shows up
    // in the profiles of large accounts
    // Room names only: a message never goes to the storage of the browser
    roomListCache?.write(
      entries.map(entry => ({ ...entry, lastMessage: null }))
    )
    return entries
  }
}

async function readRoomList(
  roomList: Pick<
    RoomList,
    'fetchRoomList' | 'fetchRoomReadState' | 'fetchRoomFlags'
  >
): Promise<RoomListEntry[]> {
  const items = await roomList.fetchRoomList()
  const entries = await Promise.all(
    items.map(async (item): Promise<RoomListEntry> => {
      const { room, lastActivityAt, lastMessage } = item
      const { unread, flags } = await readRoomUnread(roomList, room.id)
      return {
        room,
        lastActivityAt,
        lastMessage,
        notificationLevel: flags.notificationLevel,
        unread,
        tag: flags.tag
      }
    })
  )
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
