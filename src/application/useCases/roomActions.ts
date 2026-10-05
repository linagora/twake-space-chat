import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveRoomMuteError
} from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type Result } from '@/domain/result'
import {
  isEmptyFilter,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

export type SetRoomMuted = (
  roomId: string,
  isMuted: boolean,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

/** The Mute button of the info panel. */
export function makeSetRoomMuted(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SetRoomMuted {
  const { chatRepository, analytics } = deps

  return async (roomId, isMuted, input) => {
    analytics.track({ name: 'room_mute_changed', roomId, isMuted, input })
    const result = await chatRepository.saveRoomMute(roomId, isMuted)
    analytics.track(
      result.ok
        ? { name: 'room_mute_succeeded', roomId }
        : { name: 'room_mute_failed', roomId, errorCode: result.error }
    )
    return result
  }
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
  chatRepository: ChatRepository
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

    const held = (await chatRepository.fetchRoomMessages(roomId))
      .map(message => toIndexedMessage(roomId, message))
      .filter(entry => entry !== null)
    await searchIndex.saveEntries(held)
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
