import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isGif } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { isUnread } from '@/domain/readState'
import { hasGifsOff } from '@/domain/room'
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
 * one whose space is not listed, or one named like its space, reads its name
 * alone. Used by: ForwardDialog.
 */
export function roomLabelWithSpace(
  entry: RoomListEntry,
  entries: readonly RoomListEntry[]
): string {
  const space =
    entry.room.kind === 'direct' ? undefined : parentSpaceOf(entry, entries)
  const name = roomLabel(entry)
  // The first channel of a space is named like it (D729): read once
  return space && roomLabel(space) !== name
    ? `${name} (${roomLabel(space)})`
    : name
}

/**
 * The conversations ForwardDialog offers for `messages` of `fromRoomId`
 * (D234): only rooms one can write to, that is no space (D170), no replaced
 * room, no direct room whose other member left, not the room of the messages
 * (#453), and no room with GIFs turned off when one of them is a GIF (D146).
 * `filter` is matched on the label with the space, so that typing the name of
 * a space lists its channels. Used by: ForwardDialog.
 */
export function forwardTargets(
  entries: readonly RoomListEntry[],
  fromRoomId: string,
  messages: readonly Message[],
  filter: string
): RoomListEntry[] {
  const needle = normalizeForSearch(filter.trim())
  const hasGif = messages.some(
    message => message.attachment !== null && isGif(message.attachment)
  )
  return (
    entries
      .filter(
        ({ room }) =>
          room.id !== fromRoomId &&
          !room.isSpace &&
          !room.replacedBy &&
          !room.isPeerGone &&
          !(hasGif && hasGifsOff(room))
      )
      .filter(entry =>
        normalizeForSearch(roomLabelWithSpace(entry, entries)).includes(needle)
      )
      // ponytail: the 50 first matches; type to narrow a long list
      .slice(0, 50)
  )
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
