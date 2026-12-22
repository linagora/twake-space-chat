import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type MailShareTarget } from '@/application/useCases/shareMail'
import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'

import { forwardTargets, roomLabelWithSpace } from './rankRooms'

export interface MailTargetRow {
  key: string
  name: string
  avatarUrl: string | null
  target: MailShareTarget
}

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
