import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type Timelines } from '@/application/ports/Timelines'
import { isAfterDeletion } from '@/domain/deletedChats'
import {
  isEmptyFilter,
  isLocalEchoId,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

/** Adds the messages the repository holds now for these rooms to the index. */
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
  timelines: Pick<Timelines, 'fetchHasOlderMessages' | 'fetchRoomMessages'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
  analytics: Analytics
}): SearchMessages {
  const { timelines, accountPrefs, searchIndex, analytics } = deps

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

    await indexHeldMessages(timelines, searchIndex, [roomId])
    // What the user deleted is not searched (D186)
    const deleted = await accountPrefs.fetchDeletedChats()
    const messages = (await searchIndex.fetchMatches(roomId, filter)).filter(
      message =>
        !isLocalEchoId(message.messageId) &&
        isAfterDeletion(deleted, roomId, message.sentAt)
    )
    const isComplete = !(await timelines.fetchHasOlderMessages(roomId))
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
  timelines: Pick<Timelines, 'fetchRoomMessages'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
}): SearchAllMessages {
  const { timelines, accountPrefs, searchIndex } = deps
  return async (query, roomIds) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return []
    // ponytail: reads every held timeline at each search; a "seen" set per
    // room if accounts of thousands of rooms make it slow
    await indexHeldMessages(timelines, searchIndex, roomIds)
    const deleted = await accountPrefs.fetchDeletedChats()
    const found = (await searchIndex.fetchMatches(null, filter)).filter(
      message =>
        !isLocalEchoId(message.messageId) &&
        isAfterDeletion(deleted, message.roomId, message.sentAt)
    )
    return found.slice(0, SPOTCHAT_MESSAGE_LIMIT)
  }
}
