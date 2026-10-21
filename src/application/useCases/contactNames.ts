import { type Directory } from '@/application/ports/Directory'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Message } from '@/domain/message'

/** User id to the name the user gave that contact in their address book. */
export type ContactNames = ReadonlyMap<string, string>

const FRESH_MS = 60_000

/**
 * The names the user gave their contacts, read from ToM at most once a
 * minute (the room list refreshes at each sync); `reset` after a change.
 * Empty without ToM or when it fails: Matrix names then show.
 */
export function makeContactNames(deps: { directory: Directory | null }): {
  read: () => Promise<ContactNames>
  reset: () => void
} {
  let kept: { at: number; names: Promise<ContactNames> } | null = null
  return {
    read: () => {
      const { directory } = deps
      if (!directory) return Promise.resolve(new Map())
      if (!kept || Date.now() - kept.at > FRESH_MS) {
        const names = directory
          .fetchAddressBook()
          .then(
            book =>
              new Map(
                book.flatMap(({ userId, contactId, displayName }) =>
                  contactId && displayName.trim() !== ''
                    ? [[userId, displayName] as const]
                    : []
                )
              )
          )
          .catch(() => new Map<string, string>())
        kept = { at: Date.now(), names }
      }
      return kept.names
    },
    reset: () => {
      kept = null
    }
  }
}

/** The room list with the direct rooms and senders under the user's names. */
export const renameEntries = (
  entries: readonly RoomListEntry[],
  names: ContactNames
): readonly RoomListEntry[] =>
  names.size === 0
    ? entries
    : entries.map(entry => {
        const name = entry.room.directUserId
          ? names.get(entry.room.directUserId)
          : undefined
        return name ? { ...entry, room: { ...entry.room, name } } : entry
      })

/** The senders of the messages under the user's names. */
export const renameSenders = (
  messages: readonly Message[],
  names: ContactNames
): readonly Message[] =>
  names.size === 0
    ? messages
    : messages.map(message => {
        const name = names.get(message.senderId)
        return name && name !== message.senderName
          ? { ...message, senderName: name }
          : message
      })
