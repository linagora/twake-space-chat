import { type Analytics } from '@/application/ports/Analytics'
import { type Message } from '@/domain/message'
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
  clear: readonly string[]
): Promise<{
  messages: readonly IndexedMessage[]
  isComplete: boolean
  keep: (message: IndexedMessage) => boolean
}> {
  const held = await indexHeld(deps, roomIds)
  const { deleted, keep } = await readKeeps(deps, filter)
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
  return { messages, isComplete: covered.every(Boolean), keep }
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

export function makeSearchAllMessages(
  deps: SearchDeps & ServerSearchDeps & { analytics: Analytics }
): SearchAllMessages {
  const { serverSearch, roomList, analytics } = deps
  return async (query, roomIds, after) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return { ...NO_PAGE, isComplete: true }
    const clear = await clearAmong(roomList, roomIds)
    const asked = new Set(roomIds)
    const shownOf = (
      messages: readonly IndexedMessage[],
      keep: (message: IndexedMessage) => boolean
    ): readonly IndexedMessage[] =>
      newestFirst(messages.filter(m => asked.has(m.roomId) && keep(m)))
    if (after !== undefined) {
      const [{ keep }, page] = await Promise.all([
        readKeeps(deps, filter),
        askServer(serverSearch, query, clear, after)
      ])
      const { messages, next } = page ?? NO_PAGE
      return {
        messages: shownOf(messages, keep),
        isComplete: page !== null,
        next
      }
    }
    const [local, page] = await Promise.all([
      findHeld(deps, filter, roomIds, clear),
      askServer(serverSearch, query, clear).catch(() => null)
    ])
    const messages = shownOf(
      [...local.messages, ...(page?.messages ?? [])],
      local.keep
    )
    analytics.track({ name: 'messages_searched', resultCount: messages.length })
    return {
      messages,
      isComplete: local.isComplete && page !== null,
      next: page?.next ?? null
    }
  }
}
