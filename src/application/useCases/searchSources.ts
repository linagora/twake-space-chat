import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomList } from '@/application/ports/RoomList'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  type ServerSearch,
  type ServerSearchPage
} from '@/application/ports/ServerSearch'
import { type Timelines } from '@/application/ports/Timelines'
import { isAfterDeletion } from '@/domain/deletedChats'
import { type Message } from '@/domain/message'
import {
  isLocalEchoId,
  matchesFilter,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

export interface SearchDeps {
  timelines: Pick<
    Timelines,
    'fetchHasOlderMessages' | 'fetchRoomMessages' | 'fetchIgnoredUsers'
  >
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
}

export type DeletedChats = Awaited<
  ReturnType<AccountPrefs['fetchDeletedChats']>
>

const keeps =
  (deleted: DeletedChats, ignored: readonly string[], filter: SearchFilter) =>
  (message: IndexedMessage): boolean =>
    !isLocalEchoId(message.messageId) &&
    isAfterDeletion(deleted, message.roomId, message.sentAt) &&
    !ignored.includes(message.senderId) &&
    matchesFilter(message, filter)

export async function readKeeps(
  { accountPrefs, timelines }: SearchDeps,
  filter: SearchFilter
): Promise<{
  deleted: DeletedChats
  keep: (message: IndexedMessage) => boolean
}> {
  const [deleted, ignored] = await Promise.all([
    accountPrefs.fetchDeletedChats(),
    timelines.fetchIgnoredUsers()
  ])
  return { deleted, keep: keeps(deleted, ignored, filter) }
}

export const newestFirst = (
  messages: readonly IndexedMessage[]
): readonly IndexedMessage[] =>
  [...new Map(messages.map(m => [m.messageId, m])).values()].sort(
    (a, b) => b.sentAt - a.sentAt
  )

export const toEntries = (
  roomId: string,
  messages: readonly Message[]
): IndexedMessage[] =>
  messages
    .map(message => toIndexedMessage(roomId, message))
    .filter(entry => entry !== null)

// Nothing older than what Delete chat hides is missed
export const coversHistory = async (
  timelines: SearchDeps['timelines'],
  roomId: string,
  deleted: DeletedChats,
  held: readonly Message[]
): Promise<boolean> =>
  held.some(message => !isAfterDeletion(deleted, roomId, message.sentAt)) ||
  !(await timelines.fetchHasOlderMessages(roomId))

export interface ServerSearchDeps {
  serverSearch?: ServerSearch
  roomList: Pick<RoomList, 'fetchRoomList'>
}

// The server must never learn the id of an encrypted room, or of one that may be
export async function clearAmong(
  roomList: ServerSearchDeps['roomList'],
  roomIds: readonly string[]
): Promise<readonly string[]> {
  const rooms = await roomList.fetchRoomList()
  const clear = new Set(
    rooms
      .filter(item => item.room.isEncrypted === false)
      .map(item => item.room.id)
  )
  return roomIds.filter(roomId => clear.has(roomId))
}

export const NO_PAGE: ServerSearchPage = { messages: [], next: null }

// null: there are rooms to ask and no server to ask them
export async function askServer(
  serverSearch: ServerSearch | undefined,
  query: string,
  roomIds: readonly string[],
  after?: string
): Promise<ServerSearchPage | null> {
  if (roomIds.length === 0 || query.trim() === '') return NO_PAGE
  if (!serverSearch) return null
  return serverSearch.fetchMatches({
    query,
    roomIds,
    ...(after !== undefined && { after })
  })
}
