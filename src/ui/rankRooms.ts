import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { normalizeForSearch } from '@/domain/message'
import { isUnread } from '@/domain/readState'

const SHOWN = 12

/** What the lists call a room: its name, or its id while it has none. */
export function roomLabel(entry: RoomListEntry): string {
  return entry.room.name || entry.room.id
}

/** `needle` is already folded by `normalizeForSearch`. */
export function matchesRoom(entry: RoomListEntry, needle: string): boolean {
  return normalizeForSearch(roomLabel(entry)).includes(needle)
}

/** The unread rooms first, then the most recent: what Slack offers. */
export function rankRooms(
  entries: readonly RoomListEntry[],
  query: string
): RoomListEntry[] {
  const needle = normalizeForSearch(query.trim())
  return entries
    .filter(entry => matchesRoom(entry, needle))
    .toSorted(
      (a, b) =>
        Number(isUnread(b.unread)) - Number(isUnread(a.unread)) ||
        b.lastActivityAt - a.lastActivityAt
    )
    .slice(0, SHOWN)
}
