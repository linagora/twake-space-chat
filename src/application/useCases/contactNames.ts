import { type ContactNamesCache } from '@/application/ports/ContactNamesCache'
import { type Directory } from '@/application/ports/Directory'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Message } from '@/domain/message'
import { type ThreadSummary } from '@/domain/thread'

export type ContactNames = ReadonlyMap<string, string>

const FRESH_MS = 60_000

export const FIRST_NAMES_WAIT_MS = 300

export function makeContactNames(deps: {
  directory: Directory | null
  cache?: ContactNamesCache
}): {
  read: () => Promise<ContactNames>
  readQuick: () => Promise<ContactNames>
  reset: () => void
} {
  let last: ContactNames | null = deps.cache?.read() ?? null
  let at = 0
  let pending: Promise<ContactNames> | null = null
  let generation = 0
  const refresh = (): Promise<ContactNames> => {
    const mine = generation
    const keep = (names: ContactNames): ContactNames => {
      if (mine === generation) {
        last = names
        at = Date.now()
        pending = null
      }
      return names
    }
    return (pending = (
      deps.directory?.fetchOwnContacts() ?? Promise.resolve([])
    )
      .then(contacts => {
        const names = new Map(
          contacts.flatMap(({ userId, contactId, displayName }) =>
            contactId && displayName.trim() !== ''
              ? [[userId, displayName] as const]
              : []
          )
        )
        if (mine === generation) deps.cache?.write(names)
        return keep(names)
      })
      .catch(() => keep(last ?? new Map<string, string>())))
  }
  const read = (): Promise<ContactNames> => {
    if (!deps.directory) return Promise.resolve(new Map())
    if (!last) return pending ?? refresh()
    if (!pending && Date.now() - at > FRESH_MS) void refresh()
    return Promise.resolve(last)
  }
  return {
    read,
    readQuick: () => {
      const names = read()
      if (last) return names
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          resolve(new Map())
        }, FIRST_NAMES_WAIT_MS)
        void names.then(found => {
          clearTimeout(timer)
          resolve(found)
          return found
        })
      })
    },
    reset: () => {
      last = null
      pending = null
      generation += 1
    }
  }
}

export const nameOf = (
  names: ContactNames,
  userId: string | undefined,
  matrixName: string
): string => (userId ? names.get(userId) : undefined) ?? matrixName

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

const renamed = new WeakMap<
  RoomListEntry,
  { names: ContactNames; entry: RoomListEntry }
>()

export const renameEntries = (
  entries: readonly RoomListEntry[],
  names: ContactNames
): readonly RoomListEntry[] =>
  names.size === 0
    ? entries
    : entries.map(entry => {
        const known = renamed.get(entry)
        if (known?.names === names) return known.entry
        const next = renameEntry(entry, names)
        renamed.set(entry, { names, entry: next })
        return next
      })

function renameEntry(entry: RoomListEntry, names: ContactNames): RoomListEntry {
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
      senderName: nameOf(names, lastMessage.senderId, lastMessage.senderName)
    },
    lastReaction: lastReaction && {
      ...lastReaction,
      senderName: nameOf(names, lastReaction.senderId, lastReaction.senderName)
    }
  }
}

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

export const renameSenders = <T extends Message>(
  messages: readonly T[],
  names: ContactNames
): readonly T[] =>
  names.size === 0
    ? messages
    : messages.map(message => renameMessage(message, names))
