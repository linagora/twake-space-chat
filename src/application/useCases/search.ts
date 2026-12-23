import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type ServerSearchPage } from '@/application/ports/ServerSearch'
import { type Timelines } from '@/application/ports/Timelines'
import {
  isEmptyFilter,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

import {
  askServer,
  clearAmong,
  coversHistory,
  newestFirst,
  NO_PAGE,
  readKeeps,
  toEntries,
  type DeletedChats,
  type SearchDeps,
  type ServerSearchDeps
} from './searchSources'

export {
  makeSearchAllMessages,
  type SearchAllMessages,
  type SearchAllMessagesResult
} from './searchAll'

export type SearchMessagesResult =
  | {
      ok: true
      messages: readonly IndexedMessage[]
      isComplete: boolean
      isServerAsked: boolean
      next: string | null
    }
  | { ok: false; error: 'empty_query' }

export type SearchMessages = (
  roomId: string,
  filter: SearchFilter,
  input: InputMethod,
  after?: string
) => Promise<SearchMessagesResult>

async function readHeld(
  { timelines, searchIndex }: SearchDeps,
  roomId: string,
  deleted: DeletedChats,
  seen: Set<string>
): Promise<{
  fresh: readonly IndexedMessage[]
  threadIds: readonly string[]
  isComplete: boolean
}> {
  const all = await timelines.fetchRoomMessages(roomId)
  const unseen = all.filter(message => !seen.has(message.id))
  const fresh = toEntries(roomId, unseen)
  all.forEach(message => seen.add(message.id))
  await searchIndex.saveEntries(fresh)
  const threadIds = unseen.flatMap(m => (m.thread ? [m.thread.threadId] : []))
  const isComplete = await coversHistory(timelines, roomId, deleted, all)
  return { fresh, threadIds, isComplete }
}

async function findInRoom(
  deps: SearchDeps,
  roomId: string,
  filter: SearchFilter
): Promise<{
  messages: readonly IndexedMessage[]
  isComplete: boolean
  seen: Set<string>
  deleted: DeletedChats
  keep: (message: IndexedMessage) => boolean
}> {
  const { deleted, keep } = await readKeeps(deps, filter)
  const seen = new Set<string>()
  const { isComplete } = await readHeld(deps, roomId, deleted, seen)
  const messages = (await deps.searchIndex.fetchMatches(roomId, filter)).filter(
    keep
  )
  return { messages, isComplete, seen, deleted, keep }
}

async function askAboutRoom(
  { serverSearch, roomList }: ServerSearchDeps,
  roomId: string,
  query: string,
  after?: string
): Promise<ServerSearchPage & { isServerAsked: boolean }> {
  const clear = await clearAmong(roomList, [roomId])
  const page = await askServer(serverSearch, query, clear, after)
  return {
    ...(page ?? NO_PAGE),
    isServerAsked: page !== null && page !== NO_PAGE
  }
}

async function readServerPage(
  deps: SearchDeps & ServerSearchDeps,
  roomId: string,
  filter: SearchFilter,
  after: string
): Promise<SearchMessagesResult> {
  const [{ deleted, keep }, page, held] = await Promise.all([
    readKeeps(deps, filter),
    askAboutRoom(deps, roomId, filter.query, after),
    deps.timelines.fetchRoomMessages(roomId)
  ])
  return {
    ok: true,
    messages: newestFirst(page.messages.filter(keep)),
    isComplete: await coversHistory(deps.timelines, roomId, deleted, held),
    isServerAsked: page.isServerAsked,
    next: page.next
  }
}

export function makeSearchMessages(
  deps: SearchDeps & ServerSearchDeps & { analytics: Analytics }
): SearchMessages {
  const { analytics } = deps

  return async (roomId, filter, input, after) => {
    if (after !== undefined) {
      return readServerPage(deps, roomId, filter, after)
    }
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
      askAboutRoom(deps, roomId, filter.query).catch(() => ({
        ...NO_PAGE,
        isServerAsked: false
      }))
    ])
    const { isComplete } = local
    const messages = newestFirst([
      ...local.messages,
      ...remote.messages.filter(local.keep)
    ])
    analytics.track({
      name: 'room_search_completed',
      roomId,
      resultCount: messages.length,
      isComplete
    })
    const { isServerAsked, next } = remote
    return { ok: true, messages, isComplete, isServerAsked, next }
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

// The history pages leave thread replies out: each thread is read apart
async function readReplies(
  {
    timelines,
    searchIndex
  }: {
    timelines: Pick<Timelines, 'fetchThreadMessages'>
    searchIndex: SearchIndex
  },
  roomId: string,
  threadIds: readonly string[],
  seen: Set<string>,
  signal: AbortSignal
): Promise<readonly IndexedMessage[]> {
  const found: IndexedMessage[] = []
  for (const threadId of threadIds) {
    if (signal.aborted) break
    const thread = await timelines
      .fetchThreadMessages(roomId, threadId)
      .catch(() => null)
    const unseen = (thread ?? []).filter(message => !seen.has(message.id))
    unseen.forEach(message => seen.add(message.id))
    found.push(...toEntries(roomId, unseen))
  }
  await searchIndex.saveEntries(found)
  return found
}

export function makeSearchOlderMessages(
  deps: SearchDeps & {
    timelines: Pick<Timelines, 'saveOlderMessages' | 'fetchThreadMessages'>
    analytics: Analytics
  }
): SearchOlderMessages {
  const { timelines, analytics } = deps

  return async (roomId, filter, signal) => {
    if (isEmptyFilter(filter)) return { ok: false, error: 'empty_query' }
    analytics.track({ name: 'room_search_older_requested', roomId })
    const first = await findInRoom(deps, roomId, filter)
    const { seen, keep, deleted } = first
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
        const ids = held.threadIds
        const replies = await readReplies(deps, roomId, ids, seen, signal)
        for (const entry of [...held.fresh, ...replies].filter(keep)) {
          found.set(entry.messageId, entry)
        }
      }
    }
    const reason = await run()
    const messages = newestFirst([...found.values()])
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
