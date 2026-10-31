import { type InputMethod } from '@/application/analytics/events'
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

/** The user opens a conversation: it is synced in full from now on. */
export function makeOpenRoom(deps: {
  chatRepository: Pick<ChatRepository, 'saveOpenRoom'>
  analytics: Analytics
}): OpenRoom {
  return async (roomId, input) => {
    deps.analytics.track({ name: 'room_opened', roomId, input })
    await deps.chatRepository.saveOpenRoom(roomId)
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
