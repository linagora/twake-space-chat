import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isGif } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { isUnread } from '@/domain/readState'
import { hasGifsOff } from '@/domain/room'
import { holdsWord, normalizeForSearch } from '@/domain/search'
import { parentSpaceOf } from '@/domain/spaceTree'

const SHOWN = 12

export function roomLabel(entry: RoomListEntry): string {
  return entry.room.name || entry.room.id
}

export function roomLabelWithSpace(
  entry: RoomListEntry,
  entries: readonly RoomListEntry[]
): string {
  const space =
    entry.room.kind === 'direct' ? undefined : parentSpaceOf(entry, entries)
  const name = roomLabel(entry)
  return space && roomLabel(space) !== name
    ? `${name} (${roomLabel(space)})`
    : name
}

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

export function matchesRoom(
  entry: RoomListEntry,
  needle: string,
  whole = false
): boolean {
  return holdsWord(normalizeForSearch(roomLabel(entry)), needle, whole)
}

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
