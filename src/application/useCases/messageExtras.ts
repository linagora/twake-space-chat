import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import {
  type MessageReader,
  type MessageVersion,
  type RoomPins
} from '@/domain/message'
import { type Result } from '@/domain/result'
import { type SavedMessage } from '@/domain/savedMessages'

import { tracked } from './tracked'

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
  // Who is ignored is personal: never tracked
  return (userId, isIgnored, input) =>
    tracked(
      analytics,
      { name: 'person_ignored', isIgnored, input },
      () => chatRepository.saveIgnoredUser(userId, isIgnored),
      errorCode => ({ name: 'person_ignore_failed', errorCode })
    )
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
) => Promise<Result<RoomRequestError>>

/** Sends a message to the administrators of the homeserver, with a reason. */
export function makeReportMessage({
  chatRepository,
  analytics
}: Deps): ReportMessage {
  // The reason is content: only whether there is one
  return (roomId, messageId, reason, input) =>
    tracked(
      analytics,
      {
        name: 'message_reported',
        roomId,
        hasReason: reason.trim() !== '',
        input
      },
      () => chatRepository.saveReport(roomId, messageId, reason.trim()),
      errorCode => ({ name: 'message_report_failed', roomId, errorCode })
    )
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
  return (roomId, messageId, toRoomId, input) =>
    tracked(
      analytics,
      { name: 'message_forwarded', roomId, toRoomId, input },
      () => chatRepository.saveForward(roomId, messageId, toRoomId),
      errorCode => ({ name: 'message_forward_failed', roomId, errorCode })
    )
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
) => Promise<Result<RoomRequestError>>

/** Pins a message for every member of the room, or unpins it. */
export function makeSetPinned({ chatRepository, analytics }: Deps): SetPinned {
  return (roomId, messageId, isPinned, input) =>
    tracked(
      analytics,
      { name: 'message_pinned', roomId, isPinned, input },
      () => chatRepository.savePinned(roomId, messageId, isPinned),
      errorCode => ({ name: 'message_pin_failed', roomId, errorCode })
    )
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
) => Promise<Result<RoomRequestError>>

/** Saves a message for the user alone (account data), or forgets it. */
export function makeSetSaved({ chatRepository, analytics }: Deps): SetSaved {
  return (roomId, messageId, isSaved, input) =>
    tracked(
      analytics,
      { name: 'message_saved', roomId, isSaved, input },
      () => chatRepository.saveSavedMessage(roomId, messageId, isSaved),
      errorCode => ({ name: 'message_save_failed', roomId, errorCode })
    )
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
