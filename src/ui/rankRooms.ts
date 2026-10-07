import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { normalizeForSearch } from '@/domain/message'
import { isUnread } from '@/domain/readState'

const SHOWN = 12

/** The unread rooms first, then the most recent: what Slack offers. */
export function rankRooms(
  entries: readonly RoomListEntry[],
  query: string
): RoomListEntry[] {
  const needle = normalizeForSearch(query.trim())
  return entries
    .filter(entry =>
      normalizeForSearch(entry.room.name || entry.room.id).includes(needle)
    )
    .toSorted(
      (a, b) =>
        Number(isUnread(b.unread)) - Number(isUnread(a.unread)) ||
        b.lastActivityAt - a.lastActivityAt
    )
    .slice(0, SHOWN)
}
