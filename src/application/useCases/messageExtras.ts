import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type SaveRedactionError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import {
  type MessageReader,
  type MessageVersion,
  type RoomPins
} from '@/domain/message'
import { type Result } from '@/domain/result'
import { type SavedMessage } from '@/domain/savedMessages'

interface Deps {
  chatRepository: ChatRepository
  analytics: Analytics
}

export type IgnorePerson = (
  userId: string,
  isIgnored: boolean,
  input: InputMethod
) => Promise<Result<'request_failed'>>

/** Hides the messages of a person, or shows them again. */
export function makeIgnorePerson({
  chatRepository,
  analytics
}: Deps): IgnorePerson {
  return async (userId, isIgnored, input) => {
    // Who is ignored is personal: never tracked
    analytics.track({ name: 'person_ignored', isIgnored, input })
    const result = await chatRepository.saveIgnoredUser(userId, isIgnored)
    if (!result.ok) {
      analytics.track({ name: 'person_ignore_failed', errorCode: result.error })
    }
    return result
  }
}

export type FetchIgnoredUsers = () => Promise<readonly string[]>

export function makeFetchIgnoredUsers({
  chatRepository
}: Pick<Deps, 'chatRepository'>): FetchIgnoredUsers {
  return () => chatRepository.fetchIgnoredUsers()
}

export type ReportMessage = (
  roomId: string,
  messageId: string,
  reason: string,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

/** Sends a message to the administrators of the homeserver, with a reason. */
export function makeReportMessage({
  chatRepository,
  analytics
}: Deps): ReportMessage {
  return async (roomId, messageId, reason, input) => {
    // The reason is content: only whether there is one
    analytics.track({
      name: 'message_reported',
      roomId,
      hasReason: reason.trim() !== '',
      input
    })
    const result = await chatRepository.saveReport(
      roomId,
      messageId,
      reason.trim()
    )
    if (!result.ok) {
      analytics.track({
        name: 'message_report_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type ForwardMessage = (
  roomId: string,
  messageId: string,
  toRoomId: string,
  input: InputMethod
) => Promise<Result<SendMessageError>>

/** Sends a message, text or file, to another conversation. */
export function makeForwardMessage({
  chatRepository,
  analytics
}: Deps): ForwardMessage {
  return async (roomId, messageId, toRoomId, input) => {
    analytics.track({ name: 'message_forwarded', roomId, toRoomId, input })
    const result = await chatRepository.saveForward(roomId, messageId, toRoomId)
    if (!result.ok) {
      analytics.track({
        name: 'message_forward_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchPins = (roomId: string) => Promise<RoomPins>

export function makeFetchPins({
  chatRepository
}: Pick<Deps, 'chatRepository'>): FetchPins {
  return roomId => chatRepository.fetchPins(roomId)
}

export type SetPinned = (
  roomId: string,
  messageId: string,
  isPinned: boolean,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

/** Pins a message for every member of the room, or unpins it. */
export function makeSetPinned({ chatRepository, analytics }: Deps): SetPinned {
  return async (roomId, messageId, isPinned, input) => {
    analytics.track({ name: 'message_pinned', roomId, isPinned, input })
    const result = await chatRepository.savePinned(roomId, messageId, isPinned)
    if (!result.ok) {
      analytics.track({
        name: 'message_pin_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchSavedMessages = () => Promise<readonly SavedMessage[]>

export function makeFetchSavedMessages({
  chatRepository
}: Pick<Deps, 'chatRepository'>): FetchSavedMessages {
  return () => chatRepository.fetchSavedMessages()
}

export type SetSaved = (
  roomId: string,
  messageId: string,
  isSaved: boolean,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

/** Saves a message for the user alone (account data), or forgets it. */
export function makeSetSaved({ chatRepository, analytics }: Deps): SetSaved {
  return async (roomId, messageId, isSaved, input) => {
    analytics.track({ name: 'message_saved', roomId, isSaved, input })
    const result = await chatRepository.saveSavedMessage(
      roomId,
      messageId,
      isSaved
    )
    if (!result.ok) {
      analytics.track({
        name: 'message_save_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchMessageVersions = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<readonly MessageVersion[]>

/** What a corrected message said before, as « Edited » promises. */
export function makeFetchMessageVersions({
  chatRepository,
  analytics
}: Deps): FetchMessageVersions {
  return async (roomId, messageId, input) => {
    const versions = await chatRepository.fetchMessageVersions(
      roomId,
      messageId
    )
    analytics.track({
      name: 'message_history_opened',
      roomId,
      versionCount: versions.length,
      input
    })
    return versions
  }
}

export type FetchMessageReaders = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<readonly MessageReader[]>

/** Who has read a message, beyond the double tick. */
export function makeFetchMessageReaders({
  chatRepository,
  analytics
}: Deps): FetchMessageReaders {
  return async (roomId, messageId, input) => {
    const readers = await chatRepository.fetchMessageReaders(roomId, messageId)
    analytics.track({
      name: 'message_readers_opened',
      roomId,
      readerCount: readers.length,
      input
    })
    return readers
  }
}
