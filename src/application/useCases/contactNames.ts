import { type Directory } from '@/application/ports/Directory'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Message } from '@/domain/message'
import { type ThreadSummary } from '@/domain/thread'

/** User id to the name the user gave that contact in their address book. */
export type ContactNames = ReadonlyMap<string, string>

const FRESH_MS = 60_000

/**
 * The names the user gave their contacts, read from ToM. Once a minute old
 * they are still returned at once while a single refresh runs behind, so a
 * slow ToM never holds a view back; only the first read, and the one after
 * `reset` (a change to the address book), wait for ToM, as showing Matrix
 * names for a moment would be wrong. Empty without ToM or when it fails
 * (a failed refresh keeps the old names): Matrix names then show.
 */
export function makeContactNames(deps: { directory: Directory | null }): {
  read: () => Promise<ContactNames>
  reset: () => void
} {
  let last: ContactNames | null = null
  let at = 0
  let pending: Promise<ContactNames> | null = null
  let generation = 0
  const refresh = (directory: Directory): Promise<ContactNames> => {
    const mine = generation
    const keep = (names: ContactNames): ContactNames => {
      // A reset since this started: these names may predate the change
      if (mine === generation) {
        last = names
        at = Date.now()
        pending = null
      }
      return names
    }
    return (pending = directory
      .fetchAddressBook()
      .then(book =>
        keep(
          new Map(
            book.flatMap(({ userId, contactId, displayName }) =>
              contactId && displayName.trim() !== ''
                ? [[userId, displayName] as const]
                : []
            )
          )
        )
      )
      .catch(() => keep(last ?? new Map<string, string>())))
  }
  return {
    read: () => {
      const { directory } = deps
      if (!directory) return Promise.resolve(new Map())
      if (!last) return pending ?? refresh(directory)
      if (!pending && Date.now() - at > FRESH_MS) void refresh(directory)
      return Promise.resolve(last)
    },
    reset: () => {
      last = null
      pending = null
      generation += 1
    }
  }
}

/** The name the user gave this person, else the one Matrix gives. */
export const nameOf = (
  names: ContactNames,
  userId: string | undefined,
  matrixName: string
): string => (userId ? names.get(userId) : undefined) ?? matrixName

/**
 * People (members, readers, typing) under the user's names; `matrixName`
 * keeps the name Matrix gives, which a search still finds (D302).
 */
export const renamePeople = <T extends { userId: string; name: string }>(
  people: readonly T[],
  names: ContactNames
): readonly (T & { matrixName?: string })[] =>
  names.size === 0
    ? people
    : people.map(person => {
        const name = names.get(person.userId)
        return name && name !== person.name
          ? { ...person, name, matrixName: person.name }
          : person
      })

/** The room list with the direct rooms and senders under the user's names. */
export const renameEntries = (
  entries: readonly RoomListEntry[],
  names: ContactNames
): readonly RoomListEntry[] =>
  names.size === 0
    ? entries
    : entries.map(entry => {
        // A direct room named by its own m.room.name keeps that name
        const name =
          entry.room.directUserId && !entry.room.hasName
            ? names.get(entry.room.directUserId)
            : undefined
        const { lastMessage, lastReaction } = entry
        return {
          ...entry,
          room: name ? { ...entry.room, name } : entry.room,
          typing: entry.typing && renamePeople(entry.typing, names),
          lastMessage: lastMessage && {
            ...lastMessage,
            senderName: nameOf(
              names,
              lastMessage.senderId,
              lastMessage.senderName
            )
          },
          lastReaction: lastReaction && {
            ...lastReaction,
            senderName: nameOf(
              names,
              lastReaction.senderId,
              lastReaction.senderName
            )
          }
        }
      })

/**
 * A message under the user's names: its sender, the author of the message
 * it quotes, who reacted, who stopped reading there and the last reply of
 * its thread.
 */
export const renameMessage = <T extends Message>(
  message: T,
  names: ContactNames
): T => {
  const { replyTo, thread, lastReadBy } = message
  return {
    ...message,
    senderName: nameOf(names, message.senderId, message.senderName),
    replyTo: replyTo?.senderName
      ? {
          ...replyTo,
          senderName: nameOf(names, replyTo.senderId, replyTo.senderName)
        }
      : replyTo,
    reactions: message.reactions.map(reaction => ({
      ...reaction,
      senders: reaction.senders.map(sender => ({
        ...sender,
        name: nameOf(names, sender.userId, sender.name)
      }))
    })),
    ...(lastReadBy && {
      lastReadBy: lastReadBy.map(reader => ({
        ...reader,
        name: nameOf(names, reader.userId, reader.name)
      }))
    }),
    thread: thread && renameThread(thread, names)
  }
}

/** The last reply of a thread under the user's names. */
export const renameThread = (
  thread: ThreadSummary,
  names: ContactNames
): ThreadSummary =>
  thread.lastReply
    ? {
        ...thread,
        lastReply: {
          ...thread.lastReply,
          senderName: nameOf(
            names,
            thread.lastReply.senderId,
            thread.lastReply.senderName
          )
        }
      }
    : thread

/** The messages under the user's names. */
export const renameSenders = <T extends Message>(
  messages: readonly T[],
  names: ContactNames
): readonly T[] =>
  names.size === 0
    ? messages
    : messages.map(message => renameMessage(message, names))
