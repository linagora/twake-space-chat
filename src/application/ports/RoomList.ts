import {
  type RoomFlags,
  type RoomReadState,
  type RoomTag
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type RoomNotificationPrefs } from '@/domain/roomNotificationPrefs'

import { type RoomListItem, type RoomRequestError } from './ChatRepository'

export interface RoomListProgress {
  shown: number
  total: number
  isLoadingMore: boolean
}

export interface RoomList {
  saveMoreRooms(): Promise<boolean>
  fetchRoomListProgress(): Promise<RoomListProgress>
  fetchRoomList(): Promise<readonly RoomListItem[]>
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  fetchRoomFlags(roomId: string): Promise<RoomFlags>
  fetchMuteEnds(): Promise<Readonly<Record<string, number>>>
  saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>>
  saveRoomFolder(
    roomId: string,
    folder: string,
    isIn: boolean
  ): Promise<Result<RoomRequestError>>
  saveRoomNotificationPrefs(
    roomId: string,
    prefs: RoomNotificationPrefs
  ): Promise<Result<RoomRequestError>>
  saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  fetchRoomReadStates(): Promise<
    readonly {
      roomId: string
      state: RoomReadState | null
      flags: RoomFlags
    }[]
  >
}
