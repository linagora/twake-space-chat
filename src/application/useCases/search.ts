import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  isEmptyFilter,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

/** Adds the messages the repository holds now for these rooms to the index. */
async function indexHeldMessages(
  chatRepository: Pick<ChatRepository, 'fetchRoomMessages'>,
  searchIndex: SearchIndex,
  roomIds: readonly string[]
): Promise<void> {
  const held = await Promise.all(
    roomIds.map(async roomId =>
      (await chatRepository.fetchRoomMessages(roomId))
        .map(message => toIndexedMessage(roomId, message))
        .filter(entry => entry !== null)
    )
  )
  await searchIndex.saveEntries(held.flat())
}

export type SearchMessagesResult =
  | {
      ok: true
      /** Newest first. */
      messages: readonly IndexedMessage[]
      /**
       * This device has read the history to its start: no match is missing.
       * Otherwise the matches cover what it has read (index, D12).
       */
      isComplete: boolean
    }
  | { ok: false; error: 'empty_query' }

export type SearchMessages = (
  roomId: string,
  filter: SearchFilter,
  input: InputMethod
) => Promise<SearchMessagesResult>

/**
 * Searches the messages of a room, encrypted ones included: only the client
 * can read them, so it searches the local index of what this device has
 * read (fed by the repository), after adding what it holds now.
 */
export function makeSearchMessages(deps: {
  chatRepository: Pick<
    ChatRepository,
    'fetchHasOlderMessages' | 'fetchRoomMessages'
  >
  searchIndex: SearchIndex
  analytics: Analytics
}): SearchMessages {
  const { chatRepository, searchIndex, analytics } = deps

  return async (roomId, filter, input) => {
    // The query is not tracked: it is what the user is looking for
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

    await indexHeldMessages(chatRepository, searchIndex, [roomId])
    const messages = await searchIndex.fetchMatches(roomId, filter)
    const isComplete = !(await chatRepository.fetchHasOlderMessages(roomId))
    analytics.track({
      name: 'room_search_completed',
      roomId,
      resultCount: messages.length,
      isComplete
    })
    return { ok: true, messages, isComplete }
  }
}

/** At most this many messages in Spotchat: past it, search the room. */
const SPOTCHAT_MESSAGE_LIMIT = 20

export type SearchAllMessages = (
  query: string,
  roomIds: readonly string[]
) => Promise<readonly IndexedMessage[]>

/**
 * The messages of every room that match the words typed in Spotchat, newest
 * first: only what this device has read (the local index, D21), after adding
 * what the rooms given hold now (the first sync does not feed the index).
 */
export function makeSearchAllMessages(deps: {
  chatRepository: Pick<ChatRepository, 'fetchRoomMessages'>
  searchIndex: SearchIndex
}): SearchAllMessages {
  const { chatRepository, searchIndex } = deps
  return async (query, roomIds) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return []
    // ponytail: reads every held timeline at each search; a "seen" set per
    // room if accounts of thousands of rooms make it slow
    await indexHeldMessages(chatRepository, searchIndex, roomIds)
    const found = await searchIndex.fetchMatches(null, filter)
    return found.slice(0, SPOTCHAT_MESSAGE_LIMIT)
  }
}
