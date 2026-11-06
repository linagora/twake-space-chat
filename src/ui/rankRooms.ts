import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isUnread } from '@/domain/readState'
import { holdsWord, normalizeForSearch } from '@/domain/search'
import { parentSpaceOf } from '@/domain/spaceTree'

const SHOWN = 12

/** What the lists call a room: its name, or its id while it has none. */
export function roomLabel(entry: RoomListEntry): string {
  return entry.room.name || entry.room.id
}

/**
 * A room with the space it is under, « General (Projet Alpha) », so that two
 * channels of the same name are told apart. The space is the first parent of
 * the room found as a space in `entries` (`parentSpaceOf`); a direct room, or
 * one whose space is not listed, reads its name alone. Used by: ForwardDialog.
 */
export function roomLabelWithSpace(
  entry: RoomListEntry,
  entries: readonly RoomListEntry[]
): string {
  const space =
    entry.room.kind === 'direct' ? undefined : parentSpaceOf(entry, entries)
  return space ? `${roomLabel(entry)} (${roomLabel(space)})` : roomLabel(entry)
}

/**
 * `needle` is already folded by `normalizeForSearch`; `whole`: it is a whole
 * word, the user closed it with a space.
 */
export function matchesRoom(
  entry: RoomListEntry,
  needle: string,
  whole = false
): boolean {
  return holdsWord(normalizeForSearch(roomLabel(entry)), needle, whole)
}

/**
 * The unread rooms first, then the most recent: what Slack offers. `people`:
 * the ids of the people the directory found by their name, whose direct room
 * comes too, though its title is their Matrix name (D515).
 */
export function rankRooms(
  entries: readonly RoomListEntry[],
  query: string,
  people: ReadonlySet<string> = new Set()
): RoomListEntry[] {
  const needle = normalizeForSearch(query.trim())
  const whole = /\s$/.test(query)
  return entries
    .filter(
      entry =>
        matchesRoom(entry, needle, whole) ||
        (entry.room.kind === 'direct' &&
          people.has(entry.room.directUserId ?? ''))
    )
    .toSorted(
      (a, b) =>
        Number(isUnread(b.unread)) - Number(isUnread(a.unread)) ||
        b.lastActivityAt - a.lastActivityAt
    )
    .slice(0, SHOWN)
}
