import { type RoomList } from '@/application/ports/RoomList'
import {
  computeRoomUnread,
  computeSilentUnread,
  emptyReadState,
  type RoomFlags,
  type UnreadCount
} from '@/domain/readState'

/** The unread count of a room, with the flags the user set on it. */
export async function readRoomUnread(
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'fetchRoomReadState'>,
  roomId: string
): Promise<{ unread: UnreadCount; silentCount: number; flags: RoomFlags }> {
  const [readState, flags] = await Promise.all([
    roomList.fetchRoomReadState(roomId),
    roomList.fetchRoomFlags(roomId)
  ])
  const state = readState ?? emptyReadState(roomId)
  return {
    // Marked unread counts even before the sync brings the read state
    unread: computeRoomUnread(state, flags),
    silentCount: computeSilentUnread(state, flags),
    flags
  }
}
