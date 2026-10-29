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

interface SearchDeps {
  timelines: Pick<Timelines, 'fetchHasOlderMessages' | 'fetchRoomMessages'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  searchIndex: SearchIndex
}

/** The matches in the index, after adding what the room holds now. */
async function findInRoom(
  { timelines, accountPrefs, searchIndex }: SearchDeps,
  roomId: string,
  filter: SearchFilter
): Promise<{ messages: readonly IndexedMessage[]; isComplete: boolean }> {
  await indexHeldMessages(timelines, searchIndex, [roomId])
  // What the user deleted is not searched (D186)
  const deleted = await accountPrefs.fetchDeletedChats()
  const messages = (await searchIndex.fetchMatches(roomId, filter)).filter(
    message =>
      !isLocalEchoId(message.messageId) &&
      isAfterDeletion(deleted, roomId, message.sentAt)
  )
  const isComplete = !(await timelines.fetchHasOlderMessages(roomId))
  return { messages, isComplete }
}

/**
 * Searches the messages of a room, encrypted ones included: only the client
 * can read them, so it searches the local index of what this device has
 * read (fed by the repository), after adding what it holds now.
 */
export function makeSearchMessages(
  deps: SearchDeps & { analytics: Analytics }
): SearchMessages {
  const { analytics } = deps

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

    const { messages, isComplete } = await findInRoom(deps, roomId, filter)
    analytics.track({
      name: 'room_search_completed',
      roomId,
      resultCount: messages.length,
      isComplete
    })
    return { ok: true, messages, isComplete }
  }
}

/**
 * Pages after which « Search older » gives up: 40 pages of 30 messages, 1200
 * messages, a minute or so on a slow link. Asking again goes on from there.
 */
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
      /** Why it ended: a new match, the room's start, the cap, the user, an error. */
      stop: SearchOlderStop
    }
  | { ok: false; error: 'empty_query' }
>

/**
 * Pages the room history back, 30 messages at a time, searching again after
 * each page, until a match more than before shows up, the start of the room
 * is reached, the cap is hit or the user stops it.
 */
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
    let found = await findInRoom(deps, roomId, filter)
    const before = found.messages.length
    let pages = 0
    const stop = async (): Promise<SearchOlderStop> => {
      for (;;) {
        if (found.messages.length > before) return 'found'
        if (found.isComplete) return 'start'
        if (signal.aborted) return 'stopped'
        if (pages >= SEARCH_OLDER_PAGE_CAP) return 'cap'
        if (!(await timelines.saveOlderMessages(roomId)).ok) return 'failed'
        pages++
        found = await findInRoom(deps, roomId, filter)
      }
    }
    const reason = await stop()
    analytics.track({
      name: 'room_search_older_ended',
      roomId,
      pages,
      resultCount: found.messages.length,
      stop: reason
    })
    return { ok: true, ...found, stop: reason }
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
