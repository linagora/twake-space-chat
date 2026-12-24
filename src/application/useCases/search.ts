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
  askServerFirst,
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
  filter: SearchFilter,
  { deleted, keep }: Awaited<ReturnType<typeof readKeeps>>
): Promise<{
  messages: readonly IndexedMessage[]
  isComplete: boolean
  seen: Set<string>
}> {
  const seen = new Set<string>()
  const { isComplete } = await readHeld(deps, roomId, deleted, seen)
  const messages = (await deps.searchIndex.fetchMatches(roomId, filter)).filter(
    keep
  )
  return { messages, isComplete, seen }
}

async function askAboutRoom(
  roomList: ServerSearchDeps['roomList'],
  roomId: string,
  ask: (clear: readonly string[]) => Promise<ServerSearchPage | null>
): Promise<ServerSearchPage & { isServerAsked: boolean }> {
  const clear = await clearAmong(roomList, [roomId])
  const page = await ask(clear)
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
  const [{ deleted, keepFromServer }, page, held] = await Promise.all([
    readKeeps(deps, filter),
    askAboutRoom(deps.roomList, roomId, clear =>
      askServer(deps.serverSearch, filter.query, clear, after)
    ),
    deps.timelines.fetchRoomMessages(roomId)
  ])
  return {
    ok: true,
    messages: newestFirst(page.messages.filter(keepFromServer)),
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

    const keeps = await readKeeps(deps, filter)
    const { keepFromServer } = keeps
    const [local, remote] = await Promise.all([
      findInRoom(deps, roomId, filter, keeps),
      askAboutRoom(deps.roomList, roomId, clear =>
        askServerFirst(deps.serverSearch, filter.query, clear, keepFromServer)
      ).catch(() => ({
        ...NO_PAGE,
        isServerAsked: false
      }))
    ])
    const { isComplete } = local
    const messages = newestFirst([
      ...local.messages,
      ...remote.messages.filter(keepFromServer)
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
  signal: AbortSignal,
  // What the screen already shows, from the server too: finding it is no news
  shownIds?: readonly string[]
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

  return async (roomId, filter, signal, shownIds = []) => {
    if (isEmptyFilter(filter)) return { ok: false, error: 'empty_query' }
    analytics.track({ name: 'room_search_older_requested', roomId })
    const keeps = await readKeeps(deps, filter)
    const { deleted, keep } = keeps
    const first = await findInRoom(deps, roomId, filter, keeps)
    const { seen } = first
    const found = new Map(first.messages.map(m => [m.messageId, m]))
    let isComplete = first.isComplete
    const known = new Set([...found.keys(), ...shownIds])
    let hasNew = false
    let pages = 0
    let errorCode: string | undefined
    const run = async (): Promise<SearchOlderStop> => {
      for (;;) {
        if (hasNew) return 'found'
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
          hasNew ||= !known.has(entry.messageId)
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
