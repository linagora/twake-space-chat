import {
  type AnalyticsEvent,
  type InputMethod
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SyncState
} from '@/application/ports/ChatRepository'
import {
  type RoomList,
  type RoomListProgress
} from '@/application/ports/RoomList'

export type OpenRoom = (roomId: string, input: InputMethod) => Promise<void>

type OpenedKind = Extract<AnalyticsEvent, { name: 'room_opened' }>['kind']

/** The kind of the room for `room_opened`: a space whatever its posting rule. */
async function kindOf(
  roomList: Pick<RoomList, 'fetchRoomList'>,
  roomId: string
): Promise<OpenedKind> {
  const items = await roomList.fetchRoomList().catch(() => [])
  const room = items.find(item => item.room.id === roomId)?.room
  if (!room) return 'unknown'
  return room.isSpace ? 'space' : room.kind
}

/**
 * The user opens a conversation: it is synced in full from now on. The kind
 * is read beside the open, never before it: the open does not wait for it.
 */
export function makeOpenRoom(deps: {
  chatRepository: Pick<ChatRepository, 'saveOpenRoom'>
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
}): OpenRoom {
  return async (roomId, input) => {
    // ponytail: the whole list for one kind; a port reading one room if the
    // open of a large account measures slower for it
    const track = async (): Promise<void> => {
      const kind = await kindOf(deps.roomList, roomId)
      deps.analytics.track({ name: 'room_opened', roomId, input, kind })
    }
    await Promise.all([deps.chatRepository.saveOpenRoom(roomId), track()])
  }
}

export type SearchAllRooms = (query: string) => Promise<void>

/**
 * The user searches the room list: the rooms whose name matches come even
 * when the sync has not brought them yet (D504). The search itself is
 * `room_list_filtered`.
 */
export function makeSearchAllRooms(deps: {
  chatRepository: Pick<ChatRepository, 'saveRoomSearch'>
}): SearchAllRooms {
  return query => deps.chatRepository.saveRoomSearch(query)
}

export type LoadMoreRooms = () => Promise<boolean>

/** The user scrolled to the end of the room list. */
export function makeLoadMoreRooms(deps: {
  roomList: Pick<RoomList, 'saveMoreRooms'>
  analytics: Analytics
}): LoadMoreRooms {
  return async () => {
    deps.analytics.track({ name: 'more_rooms_requested' })
    return deps.roomList.saveMoreRooms()
  }
}

export type FetchRoomListProgress = () => Promise<RoomListProgress>

/** How many rooms the list holds of those the user has, and whether it widens. */
export function makeFetchRoomListProgress(deps: {
  roomList: Pick<RoomList, 'fetchRoomListProgress'>
}): FetchRoomListProgress {
  return () => deps.roomList.fetchRoomListProgress()
}

export type FetchSyncState = () => Promise<SyncState>

export function makeFetchSyncState(deps: {
  chatRepository: Pick<ChatRepository, 'fetchSyncState'>
}): FetchSyncState {
  return () => deps.chatRepository.fetchSyncState()
}
