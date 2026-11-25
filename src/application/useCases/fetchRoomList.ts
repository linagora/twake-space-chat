import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isChatHidden } from '@/domain/deletedChats'
import { NO_FLAGS } from '@/domain/readState'

import { renameEntries, type ContactNames } from './contactNames'
import { unreadOf } from './readRoomUnread'

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

/**
 * Every room of the user with its unread count, most recent first; none
 * while the first sync is not read.
 */
export function makeFetchRoomList(deps: {
  chatRepository: Pick<ChatRepository, 'fetchSyncState'>
  roomList: Pick<RoomList, 'fetchRoomList' | 'fetchRoomReadStates'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  /** What the user calls their contacts (D238); none when absent. */
  contactNames?: () => Promise<ContactNames>
}): FetchRoomList {
  const { chatRepository, roomList, accountPrefs, contactNames } = deps

  return async () => {
    // Until the first sync is read whole, with its receipts, the counts are
    // wrong (everything unread) and the rows half drawn: no list, so that the
    // screen shows its skeleton and no total counts (D518)
    if ((await chatRepository.fetchSyncState()) === 'initial') return []
    const [{ all, knownEmpty }, deleted, names] = await Promise.all([
      readRoomList(roomList),
      accountPrefs.fetchDeletedChats(),
      contactNames?.() ?? new Map<string, string>()
    ])
    // A chat the user deleted stays out until a newer message arrives (D186)
    const shown = all.filter(
      entry => !isChatHidden(deleted, entry.room.id, entry.lastActivityAt)
    )
    return renameEntries(hideEmptyDuplicates(shown, knownEmpty), names)
  }
}

/**
 * A direct room known empty (its loaded timeline reaches its creation with
 * no message) is hidden while the same person has another one that shows a
 * message (D774): never left, so what they write there is seen again. Never
 * one with something to read. Applied after D186, so a deleted chat never
 * leaves the person with no row.
 */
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
  // By room id, never by position: the two reads may not list the same rooms
  const byId = new Map(batch.map(entry => [entry.roomId, entry]))
  const entries = items.map((item): RoomListEntry => {
    const { room, lastActivityAt, lastMessage, lastReaction, typing } = item
    const { unread, silentCount, flags } = unreadOf(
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
      unread,
      silentCount,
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
