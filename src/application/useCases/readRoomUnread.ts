import { type ChatRepository } from '@/application/ports/ChatRepository'
import {
  computeRoomUnread,
  emptyReadState,
  type RoomFlags,
  type UnreadCount
} from '@/domain/readState'

/** The unread count of a room, with the flags the user set on it. */
export async function readRoomUnread(
  chatRepository: Pick<ChatRepository, 'fetchRoomFlags' | 'fetchRoomReadState'>,
  roomId: string
): Promise<{ unread: UnreadCount; flags: RoomFlags }> {
  const [readState, flags] = await Promise.all([
    chatRepository.fetchRoomReadState(roomId),
    chatRepository.fetchRoomFlags(roomId)
  ])
  return {
    // Marked unread counts even before the sync brings the read state
    unread: computeRoomUnread(readState ?? emptyReadState(roomId), flags),
    flags
  }
}
