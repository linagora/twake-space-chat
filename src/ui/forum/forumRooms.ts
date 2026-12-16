import { type RoomListEntry } from '@/application/ports/RoomListCache'

/** Whether the room is a forum (D945), by the room list; false while it is not read. */
export function isForumRoom(
  entries: readonly RoomListEntry[] | undefined,
  roomId: string
): boolean {
  return entries?.find(entry => entry.room.id === roomId)?.room.isForum === true
}
