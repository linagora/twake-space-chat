import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveRoomMuteError
} from '@/application/ports/ChatRepository'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import {
  isEmptyFilter,
  toIndexedMessage,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

export type SetNotificationLevel = (
  roomId: string,
  level: NotificationLevel,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

/** The notifications of a room: every message, mentions only, or nothing. */
export function makeSetNotificationLevel(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SetNotificationLevel {
  const { chatRepository, analytics } = deps

  return async (roomId, level, input) => {
    analytics.track({
      name: 'room_notifications_changed',
      roomId,
      level,
      input
    })
    const result = await chatRepository.saveNotificationLevel(roomId, level)
    analytics.track(
      result.ok
        ? { name: 'room_notifications_succeeded', roomId }
        : { name: 'room_notifications_failed', roomId, errorCode: result.error }
    )
    return result
  }
}

export type SetRoomTag = (
  roomId: string,
  tag: RoomTag | null,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

/** Files a room among the favourites, at the bottom (low priority), or back by its kind. */
export function makeSetRoomTag(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SetRoomTag {
  const { chatRepository, analytics } = deps
  return async (roomId, tag, input) => {
    analytics.track({
      name: 'room_tag_changed',
      roomId,
      tag: tag ?? 'none',
      input
    })
    const result = await chatRepository.saveRoomTag(roomId, tag)
    if (!result.ok) {
      analytics.track({
        name: 'room_tag_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchNotificationSettings = () => Promise<NotificationSettings>

export function makeFetchNotificationSettings(deps: {
  chatRepository: ChatRepository
}): FetchNotificationSettings {
  return () => deps.chatRepository.fetchNotificationSettings()
}

export type SaveNotificationSettings = (
  settings: NotificationSettings,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

/** The defaults of the account: direct and group rooms. */
export function makeSaveNotificationSettings(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SaveNotificationSettings {
  const { chatRepository, analytics } = deps
  return async (settings, input) => {
    analytics.track({
      name: 'notification_settings_changed',
      directMessages: settings.directMessages,
      groups: settings.groups,
      input
    })
    const result = await chatRepository.saveNotificationSettings(settings)
    if (!result.ok) {
      analytics.track({
        name: 'notification_settings_failed',
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchPrivateReceipts = () => Promise<boolean>

export function makeFetchPrivateReceipts(deps: {
  chatRepository: ChatRepository
}): FetchPrivateReceipts {
  return () => deps.chatRepository.fetchPrivateReceipts()
}

export type SavePrivateReceipts = (
  isPrivate: boolean,
  input: InputMethod
) => Promise<Result<SaveRoomMuteError>>

export function makeSavePrivateReceipts(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SavePrivateReceipts {
  const { chatRepository, analytics } = deps
  return async (isPrivate, input) => {
    analytics.track({ name: 'private_receipts_changed', isPrivate, input })
    const result = await chatRepository.savePrivateReceipts(isPrivate)
    if (!result.ok) {
      analytics.track({
        name: 'private_receipts_failed',
        errorCode: result.error
      })
    }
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
  chatRepository: ChatRepository
  searchIndex: SearchIndex
}): SearchAllMessages {
  const { chatRepository, searchIndex } = deps
  return async (query, roomIds) => {
    const filter = { query, senderId: null, since: null, hasFile: false }
    if (isEmptyFilter(filter)) return []
    // ponytail: reads every held timeline at each search; a "seen" set per
    // room if accounts of thousands of rooms make it slow
    const held = await Promise.all(
      roomIds.map(async roomId =>
        (await chatRepository.fetchRoomMessages(roomId))
          .map(message => toIndexedMessage(roomId, message))
          .filter(entry => entry !== null)
      )
    )
    await searchIndex.saveEntries(held.flat())
    const found = await searchIndex.fetchMatches(null, filter)
    return found.slice(0, SPOTCHAT_MESSAGE_LIMIT)
  }
}
