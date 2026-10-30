import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import {
  type RoomListCache,
  type RoomListEntry
} from '@/application/ports/RoomListCache'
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
  roomListCache?: RoomListCache
  /** What the user calls their contacts (D238); none when absent. */
  contactNames?: () => Promise<ContactNames>
}): FetchRoomList {
  const {
    chatRepository,
    roomList,
    accountPrefs,
    roomListCache,
    contactNames
  } = deps

  return async () => {
    // Until the first sync is read whole, with its receipts, the counts are
    // wrong (everything unread) and the rows half drawn: no list, so that the
    // screen shows its skeleton and no total counts (Dxxx)
    if ((await chatRepository.fetchSyncState()) === 'initial') return []
    const [all, deleted, names] = await Promise.all([
      readRoomList(roomList),
      accountPrefs.fetchDeletedChats(),
      contactNames?.() ?? new Map<string, string>()
    ])
    // A chat the user deleted stays out until a newer message arrives (D186)
    const entries = renameEntries(
      all.filter(
        entry => !isChatHidden(deleted, entry.room.id, entry.lastActivityAt)
      ),
      names
    )
    // ponytail: written on each refresh; throttle if the storage shows up
    // in the profiles of large accounts
    // Room names only: a message never goes to the storage of the browser
    roomListCache?.write(
      entries.map(({ typing: _typing, ...entry }) => ({
        ...entry,
        lastMessage: null,
        lastReaction: null
      }))
    )
    return entries
  }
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
