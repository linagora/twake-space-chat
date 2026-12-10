import {
  type RoomFlags,
  type RoomReadState,
  type RoomTag
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type RoomNotificationPrefs } from '@/domain/roomNotificationPrefs'

import { type RoomListItem, type RoomRequestError } from './ChatRepository'

/** How much of the room list the sync has brought. */
export interface RoomListProgress {
  /** Rooms held, at most `total`. */
  shown: number
  /** Rooms the user has joined, as the server counts them; 0 before the sync. */
  total: number
  /** The list is widening: a step was asked and its response is not in. */
  isLoadingMore: boolean
}

/** The rooms the user is in, how they are filed and read. */
export interface RoomList {
  /** Widens the window of the room list; false when every room is in it. */
  saveMoreRooms(): Promise<boolean>
  fetchRoomListProgress(): Promise<RoomListProgress>
  /** Every room the user is in, spaces and direct rooms included. */
  fetchRoomList(): Promise<readonly RoomListItem[]>
  /** The rooms and sub-spaces that are direct children of the space. */
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  /** Muted, marked unread: unknown rooms have no flag. */
  fetchRoomFlags(roomId: string): Promise<RoomFlags>
  /**
   * The end of the timed mute of every room that has one, epoch ms: a read of
   * the account data alone, light enough for a timer.
   */
  fetchMuteEnds(): Promise<Readonly<Record<string, number>>>
  /** Files the room as a favourite or low priority (`m.tag`); null: neither. */
  saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>>
  /** Puts the room in a folder of the user, or takes it out (`u.<name>` tag). */
  saveRoomFolder(
    roomId: string,
    folder: string,
    isIn: boolean
  ): Promise<Result<RoomRequestError>>
  /**
   * The advanced settings of the room: Desktop (account data), Mobile (a
   * push rule of the server), « Follow every thread » and « Badge every new
   * message », read back in its flags; its notification level is left as it
   * is. A refused Mobile saves nothing.
   */
  saveRoomNotificationPrefs(
    roomId: string,
    prefs: RoomNotificationPrefs
  ): Promise<Result<RoomRequestError>>
  saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  /**
   * The read state and the flags of every room of the list, in one call: the
   * loop runs where the client lives, so a screen pays one round trip, not
   * two per room (D690).
   */
  fetchRoomReadStates(): Promise<
    readonly {
      roomId: string
      state: RoomReadState | null
      flags: RoomFlags
    }[]
  >
}
