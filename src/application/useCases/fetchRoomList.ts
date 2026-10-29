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

/** Every room of the user with its unread count, most recent first. */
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
    if ((await chatRepository.fetchSyncState()) === 'initial') {
      // The first sync brings the rooms a few at a time: the rows it has not
      // brought yet stay where they were, so the list does not jump
      const synced = new Set(all.map(entry => entry.room.id))
      const pending = (roomListCache?.read() ?? []).filter(
        entry => !synced.has(entry.room.id)
      )
      return [...entries, ...pending].sort(
        (a, b) => b.lastActivityAt - a.lastActivityAt
      )
    }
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
