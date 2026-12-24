import { type Analytics } from '@/application/ports/Analytics'
import { type ServerSearchPage } from '@/application/ports/ServerSearch'
import { type Message } from '@/domain/message'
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
  type SearchDeps,
  type ServerSearchDeps
} from './searchSources'

async function indexHeld(
  { timelines, searchIndex }: SearchDeps,
  roomIds: readonly string[]
): Promise<ReadonlyMap<string, readonly Message[]>> {
  const held = new Map(
    await Promise.all(
      roomIds.map(
        async roomId =>
          [roomId, await timelines.fetchRoomMessages(roomId)] as const
      )
    )
  )
  await searchIndex.saveEntries(
    [...held].flatMap(([roomId, messages]) => toEntries(roomId, messages))
  )
  return held
}

async function findHeld(
  deps: SearchDeps,
  filter: SearchFilter,
  roomIds: readonly string[],
  clear: readonly string[],
  { deleted, keep }: Awaited<ReturnType<typeof readKeeps>>
): Promise<{
  messages: readonly IndexedMessage[]
  isComplete: boolean
}> {
  const held = await indexHeld(deps, roomIds)
  const covered = await Promise.all(
    [...held]
      .filter(([roomId]) => !clear.includes(roomId))
      .map(([roomId, messages]) =>
        coversHistory(deps.timelines, roomId, deleted, messages)
      )
  )
  const messages = (await deps.searchIndex.fetchMatches(null, filter)).filter(
    keep
  )
  return { messages, isComplete: covered.every(Boolean) }
}

export interface SearchAllMessagesResult {
  messages: readonly IndexedMessage[]
  isComplete: boolean
  next: string | null
}

export type SearchAllMessages = (
  query: string,
  roomIds: readonly string[],
  after?: string
) => Promise<SearchAllMessagesResult>

export const SERVER_ANSWER_MS = 60_000

// An open search is run again at every change of the sync. The new messages
// come from the device: the server is not asked again each time, nor after a
// refusal (429)
function makeRecentAnswer(): (
  key: string,
  ask: () => Promise<ServerSearchPage | null>
) => Promise<ServerSearchPage | null> {
  let recent: {
    key: string
    at: number
    page: Promise<ServerSearchPage | null>
  } | null = null
  return (key, ask) => {
    const now = Date.now()
    if (recent?.key !== key || now - recent.at >= SERVER_ANSWER_MS) {
      recent = { key, at: now, page: ask().catch(() => null) }
    }
    return recent.page
  }
}

export function makeSearchAllMessages(
  deps: SearchDeps & ServerSearchDeps & { analytics: Analytics }
): SearchAllMessages {
  const { serverSearch, roomList, analytics } = deps
  const recentAnswer = makeRecentAnswer()
  return async (query, roomIds, after) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return { ...NO_PAGE, isComplete: true }
    const clear = await clearAmong(roomList, roomIds)
    const asked = new Set(roomIds)
    const keeps = await readKeeps(deps, filter)
    const { keepFromServer } = keeps
    const isAsked = (message: IndexedMessage): boolean =>
      asked.has(message.roomId)
    if (after !== undefined) {
      const page = await askServer(serverSearch, query, clear, after)
      const { messages, next } = page ?? NO_PAGE
      return {
        messages: newestFirst(messages.filter(keepFromServer)),
        isComplete: page !== null,
        next
      }
    }
    const [local, page] = await Promise.all([
      findHeld(deps, filter, roomIds, clear, keeps),
      recentAnswer(JSON.stringify([query, clear]), () =>
        askServerFirst(serverSearch, query, clear, keepFromServer)
      )
    ])
    const messages = newestFirst([
      ...local.messages.filter(isAsked),
      ...(page?.messages ?? []).filter(keepFromServer)
    ])
    analytics.track({ name: 'messages_searched', resultCount: messages.length })
    return {
      messages,
      isComplete: local.isComplete && page !== null,
      next: page?.next ?? null
    }
  }
}
