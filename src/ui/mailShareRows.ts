import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type MailShareTarget } from '@/application/useCases/shareMail'
import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'

import { forwardTargets, roomLabelWithSpace } from './rankRooms'

/** One choice of the screen of a shared e-mail: a person or a room. */
export interface MailTargetRow {
  /** Names the choice among the rows. */
  key: string
  name: string
  avatarUrl: string | null
  target: MailShareTarget
}

/**
 * The places an e-mail can go: the sender first when ToM knows them (their
 * direct room if there already is one in the list, shown once, there and not
 * among the rooms; else the chat is made on send), then the rooms one can
 * write to that match `filter`.
 */
export function mailTargetRows(
  entries: readonly RoomListEntry[],
  sender: Contact | null,
  filter: string
): MailTargetRow[] {
  const direct = sender
    ? entries.find(entry => entry.room.directUserId === sender.userId)
    : undefined
  const needle = normalizeForSearch(filter.trim())
  const person: MailTargetRow[] =
    sender && normalizeForSearch(sender.displayName).includes(needle)
      ? [
          {
            key: `person:${sender.userId}`,
            name: sender.displayName,
            avatarUrl: direct?.room.avatarUrl ?? null,
            target: direct
              ? { roomId: direct.room.id }
              : { userId: sender.userId }
          }
        ]
      : []
  const rooms = forwardTargets(entries, '', [], filter)
    .filter(entry => entry !== direct)
    .map(entry => ({
      key: `room:${entry.room.id}`,
      name: roomLabelWithSpace(entry, entries),
      avatarUrl: entry.room.avatarUrl ?? null,
      target: { roomId: entry.room.id }
    }))
  return [...person, ...rooms]
}
