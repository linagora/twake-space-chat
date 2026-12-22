import { type RoomListEntry } from '@/application/ports/RoomListCache'

export function isForumRoom(
  entries: readonly RoomListEntry[] | undefined,
  roomId: string
): boolean {
  return entries?.find(entry => entry.room.id === roomId)?.room.isForum === true
}
