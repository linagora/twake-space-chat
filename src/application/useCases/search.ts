import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomList } from '@/application/ports/RoomList'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type Timelines } from '@/application/ports/Timelines'
import { isAfterDeletion } from '@/domain/deletedChats'
import {
  isEmptyFilter,
  isLocalEchoId,
  matchesFilter,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

async function indexHeldMessages(
  timelines: Pick<Timelines, 'fetchRoomMessages'>,
  searchIndex: SearchIndex,
  roomIds: readonly string[]
): Promise<void> {
  const held = await Promise.all(
    roomIds.map(async roomId =>
      (await timelines.fetchRoomMessages(roomId))
        .map(message => toIndexedMessage(roomId, message))
        .filter(entry => entry !== null)
    )
  )
  await searchIndex.saveEntries(held.flat())
}

export type SearchMessagesResult =
  | {
      ok: true
      messages: readonly IndexedMessage[]
      isComplete: boolean
    }
  | { ok: false; error: 'empty_query' }

export type SearchMessages = (
  roomId: string,
  filter: SearchFilter,
  input: InputMethod
) => Promise<SearchMessagesResult>

interface SearchDeps {
  timelines: Pick<
    Timelines,
    'fetchHasOlderMessages' | 'fetchRoomMessages' | 'fetchIgnoredUsers'
  >
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
}

const keeps =
  (
    deleted: Awaited<ReturnType<AccountPrefs['fetchDeletedChats']>>,
    ignored: readonly string[],
    roomId: string
  ) =>
  (message: IndexedMessage): boolean =>
    !isLocalEchoId(message.messageId) &&
    isAfterDeletion(deleted, roomId, message.sentAt) &&
    !ignored.includes(message.senderId)

async function readHeld(
  { timelines, searchIndex }: SearchDeps,
  roomId: string,
  deleted: Awaited<ReturnType<AccountPrefs['fetchDeletedChats']>>,
  seen: Set<string>
): Promise<{ fresh: readonly IndexedMessage[]; isComplete: boolean }> {
  const all = await timelines.fetchRoomMessages(roomId)
  const fresh = all
    .filter(message => !seen.has(message.id))
    .map(message => toIndexedMessage(roomId, message))
    .filter(entry => entry !== null)
  all.forEach(message => seen.add(message.id))
  await searchIndex.saveEntries(fresh)
  const isComplete =
    all.some(message => !isAfterDeletion(deleted, roomId, message.sentAt)) ||
    !(await timelines.fetchHasOlderMessages(roomId))
  return { fresh, isComplete }
}

async function findInRoom(
  deps: SearchDeps,
  roomId: string,
  filter: SearchFilter
): Promise<{
  messages: readonly IndexedMessage[]
  isComplete: boolean
  seen: Set<string>
  keep: (message: IndexedMessage) => boolean
}> {
  const [deleted, ignored] = await Promise.all([
    deps.accountPrefs.fetchDeletedChats(),
    deps.timelines.fetchIgnoredUsers()
  ])
  const seen = new Set<string>()
  const { isComplete } = await readHeld(deps, roomId, deleted, seen)
  const keep = keeps(deleted, ignored, roomId)
  const messages = (await deps.searchIndex.fetchMatches(roomId, filter)).filter(
    keep
  )
  return { messages, isComplete, seen, keep }
}

async function askServer(
  { serverSearch, roomList }: ServerSearchDeps,
  roomId: string,
  query: string
): Promise<readonly IndexedMessage[]> {
  if (!serverSearch || !roomList || query.trim() === '') return []
  try {
    const rooms = await roomList.fetchRoomList()
    const room = rooms.find(item => item.room.id === roomId)?.room
    if (room?.isEncrypted !== false) return []
    return await serverSearch.fetchMatches(roomId, query)
  } catch {
    return []
  }
}

interface ServerSearchDeps {
  serverSearch?: ServerSearch
  roomList?: Pick<RoomList, 'fetchRoomList'>
}

export function makeSearchMessages(
  deps: SearchDeps & ServerSearchDeps & { analytics: Analytics }
): SearchMessages {
  const { analytics } = deps

  return async (roomId, filter, input) => {
    analytics.track({
      name: 'room_search_submitted',
      roomId,
      input,
      hasAuthorFilter: filter.senderId !== null,
      hasDateFilter: filter.since !== null,
      hasFileFilter: filter.hasFile
    })
    if (isEmptyFilter(filter)) {
      analytics.track({
        name: 'room_search_failed',
        roomId,
        errorCode: 'empty_query'
      })
      return { ok: false, error: 'empty_query' }
    }

    const [local, remote] = await Promise.all([
      findInRoom(deps, roomId, filter),
      askServer(deps, roomId, filter.query)
    ])
    const { isComplete } = local
    const found = new Map(local.messages.map(m => [m.messageId, m]))
    for (const entry of remote) {
      if (
        !found.has(entry.messageId) &&
        local.keep(entry) &&
        matchesFilter(entry, filter)
      ) {
        found.set(entry.messageId, entry)
      }
    }
    const messages = [...found.values()].sort((a, b) => b.sentAt - a.sentAt)
    analytics.track({
      name: 'room_search_completed',
      roomId,
      resultCount: messages.length,
      isComplete
    })
    return { ok: true, messages, isComplete }
  }
}

export const SEARCH_OLDER_PAGE_CAP = 40

type SearchOlderStop = 'found' | 'start' | 'cap' | 'stopped' | 'failed'

export type SearchOlderMessages = (
  roomId: string,
  filter: SearchFilter,
  signal: AbortSignal
) => Promise<
  | {
      ok: true
      messages: readonly IndexedMessage[]
      isComplete: boolean
      stop: SearchOlderStop
    }
  | { ok: false; error: 'empty_query' }
>

export function makeSearchOlderMessages(
  deps: SearchDeps & {
    timelines: Pick<Timelines, 'saveOlderMessages'>
    analytics: Analytics
  }
): SearchOlderMessages {
  const { timelines, analytics } = deps

  return async (roomId, filter, signal) => {
    if (isEmptyFilter(filter)) return { ok: false, error: 'empty_query' }
    analytics.track({ name: 'room_search_older_requested', roomId })
    const first = await findInRoom(deps, roomId, filter)
    const { seen, keep } = first
    const deleted = await deps.accountPrefs.fetchDeletedChats()
    const found = new Map(first.messages.map(m => [m.messageId, m]))
    let isComplete = first.isComplete
    const before = found.size
    let pages = 0
    let errorCode: string | undefined
    const run = async (): Promise<SearchOlderStop> => {
      for (;;) {
        if (found.size > before) return 'found'
        if (isComplete) return 'start'
        if (signal.aborted) return 'stopped'
        if (pages >= SEARCH_OLDER_PAGE_CAP) return 'cap'
        const page = await timelines.saveOlderMessages(roomId)
        if (!page.ok) {
          errorCode = page.error
          return 'failed'
        }
        pages++
        const held = await readHeld(deps, roomId, deleted, seen)
        isComplete = held.isComplete
        for (const entry of held.fresh) {
          if (keep(entry) && matchesFilter(entry, filter)) {
            found.set(entry.messageId, entry)
          }
        }
      }
    }
    const reason = await run()
    const messages = [...found.values()].sort((a, b) => b.sentAt - a.sentAt)
    analytics.track({
      name: 'room_search_older_ended',
      roomId,
      pages,
      resultCount: messages.length,
      stop: reason,
      ...(errorCode && { errorCode })
    })
    return { ok: true, messages, isComplete, stop: reason }
  }
}

const SPOTCHAT_MESSAGE_LIMIT = 20

export type SearchAllMessages = (
  query: string,
  roomIds: readonly string[]
) => Promise<readonly IndexedMessage[]>

export function makeSearchAllMessages(deps: {
  timelines: Pick<Timelines, 'fetchRoomMessages'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
  analytics: Analytics
}): SearchAllMessages {
  const { timelines, accountPrefs, searchIndex, analytics } = deps
  return async (query, roomIds) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return []
    await indexHeldMessages(timelines, searchIndex, roomIds)
    const deleted = await accountPrefs.fetchDeletedChats()
    const found = (await searchIndex.fetchMatches(null, filter)).filter(
      message =>
        !isLocalEchoId(message.messageId) &&
        isAfterDeletion(deleted, message.roomId, message.sentAt)
    )
    const shown = found.slice(0, SPOTCHAT_MESSAGE_LIMIT)
    analytics.track({ name: 'messages_searched', resultCount: shown.length })
    return shown
  }
}
