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

async function kindOf(
  roomList: Pick<RoomList, 'fetchRoomList'>,
  roomId: string
): Promise<OpenedKind> {
  const items = await roomList.fetchRoomList().catch(() => [])
  const room = items.find(item => item.room.id === roomId)?.room
  if (!room) return 'unknown'
  return room.isSpace ? 'space' : room.kind
}

export function makeOpenRoom(deps: {
  chatRepository: Pick<ChatRepository, 'saveOpenRoom'>
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
}): OpenRoom {
  return async (roomId, input) => {
    const track = async (): Promise<void> => {
      const kind = await kindOf(deps.roomList, roomId)
      deps.analytics.track({ name: 'room_opened', roomId, input, kind })
    }
    await Promise.all([deps.chatRepository.saveOpenRoom(roomId), track()])
  }
}

export type SearchAllRooms = (query: string) => Promise<void>

export function makeSearchAllRooms(deps: {
  chatRepository: Pick<ChatRepository, 'saveRoomSearch'>
}): SearchAllRooms {
  return query => deps.chatRepository.saveRoomSearch(query)
}

export type LoadMoreRooms = () => Promise<boolean>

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
