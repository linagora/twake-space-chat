import { type RoomFlags, type RoomReadState } from '@/domain/readState'

import { type RoomListItem } from './ChatRepository'

export interface RoomListRow {
  item: RoomListItem
  readState: {
    roomId: string
    state: RoomReadState | null
    flags: RoomFlags
  }
}

export interface RoomListVersion {
  source: string
  revision: number
}

export interface RoomListChanges {
  version: RoomListVersion
  rows: readonly RoomListRow[]
  roomIds?: readonly string[]
}

export interface RoomListFeed {
  fetchRoomListChanges(since: RoomListVersion | null): Promise<RoomListChanges>
}
