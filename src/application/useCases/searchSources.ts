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

type Keep = (message: IndexedMessage) => boolean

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
  keep: Keep
  keepFromServer: Keep
}> {
  const [deleted, ignored] = await Promise.all([
    accountPrefs.fetchDeletedChats(),
    timelines.fetchIgnoredUsers()
  ])
  return {
    deleted,
    keep: keeps(deleted, ignored, filter),
    // The server also matches other forms of a word: its word is taken
    keepFromServer: keeps(deleted, ignored, { ...filter, query: '' })
  }
}

// The first copy wins: the device knows the edits, the server search does not
export function newestFirst(
  messages: readonly IndexedMessage[]
): readonly IndexedMessage[] {
  const byId = new Map<string, IndexedMessage>()
  for (const message of messages) {
    if (!byId.has(message.messageId)) byId.set(message.messageId, message)
  }
  return [...byId.values()].sort((a, b) => b.sentAt - a.sentAt)
}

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

const FIRST_PAGE_CAP = 5

// A page can hold only messages that are not shown (deleted chat, ignored
// person): the first answer goes on to one that has something to show
export async function askServerFirst(
  serverSearch: ServerSearch | undefined,
  query: string,
  roomIds: readonly string[],
  keep: Keep
): Promise<ServerSearchPage | null> {
  let page = await askServer(serverSearch, query, roomIds)
  for (let asked = 1; asked < FIRST_PAGE_CAP; asked++) {
    if (!page?.next || page.messages.some(keep)) break
    page = await askServer(serverSearch, query, roomIds, page.next)
  }
  return page
}
