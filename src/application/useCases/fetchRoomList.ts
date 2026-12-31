import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import {
  type ChatRepository,
  type RoomListItem
} from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isChatHidden } from '@/domain/deletedChats'
import { NO_FLAGS } from '@/domain/readState'

import { renameEntries, type ContactNames } from './contactNames'
import { unreadOf } from './readRoomUnread'

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

export function makeFetchRoomList(deps: {
  chatRepository: Pick<ChatRepository, 'fetchSyncState'>
  roomList: Pick<RoomList, 'fetchRoomList' | 'fetchRoomReadStates'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  contactNames?: () => Promise<ContactNames>
}): FetchRoomList {
  const { chatRepository, roomList, accountPrefs, contactNames } = deps

  return async () => {
    if ((await chatRepository.fetchSyncState()) === 'initial') return []
    const [{ all, knownEmpty }, deleted, names] = await Promise.all([
      readRoomList(roomList),
      accountPrefs.fetchDeletedChats(),
      contactNames?.() ?? new Map<string, string>()
    ])
    const shown = all.filter(
      entry => !isChatHidden(deleted, entry.room.id, entry.lastActivityAt)
    )
    return renameEntries(hideEmptyDuplicates(shown, knownEmpty), names)
  }
}

function hideEmptyDuplicates(
  entries: readonly RoomListEntry[],
  knownEmpty: ReadonlySet<string>
): RoomListEntry[] {
  const spoken = new Set(
    entries
      .filter(entry => entry.room.kind === 'direct' && entry.lastMessage)
      .map(entry => entry.room.directUserId)
  )
  spoken.delete(undefined)
  return entries.filter(
    entry =>
      !knownEmpty.has(entry.room.id) ||
      entry.lastMessage !== null ||
      entry.room.kind !== 'direct' ||
      !spoken.has(entry.room.directUserId) ||
      hasSomethingToRead(entry)
  )
}

function hasSomethingToRead({ unread, silentCount }: RoomListEntry): boolean {
  return (
    unread.unreadCount > 0 ||
    unread.mentionCount > 0 ||
    unread.isMarkedUnread === true ||
    (silentCount ?? 0) > 0
  )
}

type ReadStateEntry = Awaited<
  ReturnType<RoomList['fetchRoomReadStates']>
>[number]

// A room the worker did not send again keeps its entry, and its row
const entriesOf = new WeakMap<
  RoomListItem,
  { read: ReadStateEntry | undefined; entry: RoomListEntry }
>()

function toEntry(
  item: RoomListItem,
  read: ReadStateEntry | undefined
): RoomListEntry {
  const known = entriesOf.get(item)
  if (known && known.read === read) return known.entry
  const { room, lastActivityAt, lastMessage, lastReaction, typing } = item
  const { flags, ...waiting } = unreadOf(
    read?.state ?? null,
    read?.flags ?? NO_FLAGS,
    room.id
  )
  const entry: RoomListEntry = {
    room,
    lastActivityAt,
    lastMessage,
    lastReaction,
    typing,
    notificationLevel: flags.notificationLevel,
    ...waiting,
    tag: flags.tag,
    folders: flags.folders ?? []
  }
  entriesOf.set(item, { read, entry })
  return entry
}

async function readRoomList(
  roomList: Pick<RoomList, 'fetchRoomList' | 'fetchRoomReadStates'>
): Promise<{ all: RoomListEntry[]; knownEmpty: Set<string> }> {
  const [items, batch] = await Promise.all([
    roomList.fetchRoomList(),
    roomList.fetchRoomReadStates()
  ])
  const byId = new Map(batch.map(entry => [entry.roomId, entry]))
  return {
    all: items
      .map(item => toEntry(item, byId.get(item.room.id)))
      .sort((a, b) => b.lastActivityAt - a.lastActivityAt),
    knownEmpty: new Set(
      items.filter(item => item.isKnownEmpty).map(item => item.room.id)
    )
  }
}
