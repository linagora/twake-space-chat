import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isChatHidden } from '@/domain/deletedChats'

import { renameEntries, type ContactNames } from './contactNames'
import { readRoomUnread } from './readRoomUnread'

export type FetchRoomList = () => Promise<readonly RoomListEntry[]>

/**
 * Every room of the user with its unread count, most recent first; none
 * while the first sync is not read.
 */
export function makeFetchRoomList(deps: {
  chatRepository: Pick<ChatRepository, 'fetchSyncState'>
  roomList: Pick<
    RoomList,
    'fetchRoomFlags' | 'fetchRoomList' | 'fetchRoomReadState'
  >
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
    const [all, deleted, names] = await Promise.all([
      readRoomList(roomList),
      accountPrefs.fetchDeletedChats(),
      contactNames?.() ?? new Map<string, string>()
    ])
    // A chat the user deleted stays out until a newer message arrives (D186)
    const shown = all.filter(
      entry => !isChatHidden(deleted, entry.room.id, entry.lastActivityAt)
    )
    return renameEntries(hideEmptyDuplicates(shown), names)
  }
}

/**
 * An empty direct room is hidden while the same person has another one that
 * shows a message (D772): never left, so what they write there is seen again.
 * Applied after D186, so a deleted chat never leaves the person with no row.
 */
function hideEmptyDuplicates(
  entries: readonly RoomListEntry[]
): RoomListEntry[] {
  const spoken = new Set(
    entries
      .filter(entry => entry.room.kind === 'direct' && entry.lastMessage)
      .map(entry => entry.room.directUserId)
  )
  spoken.delete(undefined)
  return entries.filter(
    entry =>
      entry.lastMessage !== null ||
      entry.room.kind !== 'direct' ||
      !spoken.has(entry.room.directUserId)
  )
}

async function readRoomList(
  roomList: Pick<
    RoomList,
    'fetchRoomList' | 'fetchRoomReadState' | 'fetchRoomFlags'
  >
): Promise<RoomListEntry[]> {
  const items = await roomList.fetchRoomList()
  const entries = await Promise.all(
    items.map(async (item): Promise<RoomListEntry> => {
      const { room, lastActivityAt, lastMessage, lastReaction, typing } = item
      const { unread, silentCount, flags } = await readRoomUnread(
        roomList,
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
  )
  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
