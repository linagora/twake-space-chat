import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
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

async function readRoomList(
  roomList: Pick<RoomList, 'fetchRoomList' | 'fetchRoomReadStates'>
): Promise<{ all: RoomListEntry[]; knownEmpty: Set<string> }> {
  const [items, batch] = await Promise.all([
    roomList.fetchRoomList(),
    roomList.fetchRoomReadStates()
  ])
  const byId = new Map(batch.map(entry => [entry.roomId, entry]))
  const entries = items.map((item): RoomListEntry => {
    const { room, lastActivityAt, lastMessage, lastReaction, typing } = item
    const { flags, ...waiting } = unreadOf(
      byId.get(room.id)?.state ?? null,
      byId.get(room.id)?.flags ?? NO_FLAGS,
      room.id
    )
    return {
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
  })
  return {
    all: entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt),
    knownEmpty: new Set(
      items.filter(item => item.isKnownEmpty).map(item => item.room.id)
    )
  }
}
