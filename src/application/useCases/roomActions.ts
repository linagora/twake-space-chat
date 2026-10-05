import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type FetchOlderMessagesError,
  type SaveRoomMuteError
} from '@/application/ports/ChatRepository'
import { matchesQuery, type Message } from '@/domain/message'
import { type Result } from '@/domain/result'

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

/** Pages of history a search reads at most, to keep a search bounded. */
export const SEARCH_MAX_PAGES = 20

export type SearchMessagesResult =
  | {
      ok: true
      /** Newest first. */
      messages: readonly Message[]
      /** All the history was read: no match is missing. */
      isComplete: boolean
    }
  | { ok: false; error: 'empty_query' | FetchOlderMessagesError }

export type SearchMessages = (
  roomId: string,
  query: string,
  input: InputMethod
) => Promise<SearchMessagesResult>

/**
 * Searches the messages of a room, encrypted ones included: only the client
 * can read them, so it reads the history back page by page (at most
 * `SEARCH_MAX_PAGES`) and matches what it holds. Tells when the history was
 * not read to the end.
 */
export function makeSearchMessages(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SearchMessages {
  const { chatRepository, analytics } = deps

  return async (roomId, query, input) => {
    // The query is not tracked: it is what the user is looking for
    analytics.track({ name: 'room_search_submitted', roomId, input })

    const fail = (
      error: 'empty_query' | FetchOlderMessagesError
    ): SearchMessagesResult => {
      analytics.track({ name: 'room_search_failed', roomId, errorCode: error })
      return { ok: false, error }
    }
    if (query.trim() === '') return fail('empty_query')

    let pages = 0
    while (
      pages < SEARCH_MAX_PAGES &&
      (await chatRepository.fetchHasOlderMessages(roomId))
    ) {
      const loaded = await chatRepository.saveOlderMessages(roomId)
      if (!loaded.ok) return fail(loaded.error)
      pages += 1
    }

    const messages = (await chatRepository.fetchRoomMessages(roomId))
      .filter(message => matchesQuery(message, query))
      .reverse()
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
