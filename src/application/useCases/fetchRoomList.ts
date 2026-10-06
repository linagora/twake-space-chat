import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomListCache } from '@/application/ports/RoomListCache'
import { type NotificationLevel } from '@/domain/notifications'
import {
  computeRoomUnread,
  emptyReadState,
  type RoomTag,
  type UnreadCount
} from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type RoomPreview } from '@/domain/roomPreview'

export interface RoomListEntry {
  room: Room
  unread: UnreadCount
  lastActivityAt: number
  /** The line under the name of the room; null when none is held. */
  lastMessage: RoomPreview | null
  /** Muted (`mentions`, `none`): the list shows it beside the name. */
  notificationLevel: NotificationLevel
  /** Favourite or low priority; absent in a list kept by an older version. */
  tag?: RoomTag | null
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
    // Room names only: a message never goes to the storage of the browser
    roomListCache?.write(
      entries.map(entry => ({ ...entry, lastMessage: null }))
    )
    return entries
  }
}

async function readRoomList(
  chatRepository: ChatRepository
): Promise<RoomListEntry[]> {
  const items = await chatRepository.fetchRoomList()
  const entries = await Promise.all(
    items.map(async (item): Promise<RoomListEntry> => {
      const { room, lastActivityAt, lastMessage } = item
      const [readState, flags] = await Promise.all([
        chatRepository.fetchRoomReadState(room.id),
        chatRepository.fetchRoomFlags(room.id)
      ])
      return {
        room,
        lastActivityAt,
        lastMessage,
        notificationLevel: flags.notificationLevel,
        // Marked unread counts even before the sync brings the read state
        unread: computeRoomUnread(readState ?? emptyReadState(room.id), flags),
        tag: flags.tag
      }
    })
  )
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
