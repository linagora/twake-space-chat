import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'
import {
  type MessageReader,
  type MessageVersion,
  type RoomPins
} from '@/domain/message'
import { type Result } from '@/domain/result'
import { type SavedMessage } from '@/domain/savedMessages'

import { tracked } from './tracked'

export type IgnorePerson = (
  userId: string,
  isIgnored: boolean,
  input: InputMethod
) => Promise<Result<'request_failed'>>

/** Hides the messages of a person, or shows them again. */
export function makeIgnorePerson({
  timelines,
  analytics
}: {
  timelines: Pick<Timelines, 'saveIgnoredUser'>
  analytics: Analytics
}): IgnorePerson {
  // Who is ignored is personal: never tracked
  return (userId, isIgnored, input) =>
    tracked(
      analytics,
      { name: 'person_ignored', isIgnored, input },
      () => timelines.saveIgnoredUser(userId, isIgnored),
      errorCode => ({ name: 'person_ignore_failed', errorCode })
    )
}

export type FetchIgnoredUsers = () => Promise<readonly string[]>

export function makeFetchIgnoredUsers({
  timelines
}: {
  timelines: Pick<Timelines, 'fetchIgnoredUsers'>
}): FetchIgnoredUsers {
  return () => timelines.fetchIgnoredUsers()
}

export type ReportMessage = (
  roomId: string,
  messageId: string,
  reason: string,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Sends a message to the administrators of the homeserver, with a reason. */
export function makeReportMessage({
  messageSender,
  analytics
}: {
  messageSender: Pick<MessageSender, 'saveReport'>
  analytics: Analytics
}): ReportMessage {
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
      () => messageSender.saveReport(roomId, messageId, reason.trim()),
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
  messageSender,
  analytics
}: {
  messageSender: Pick<MessageSender, 'saveForward'>
  analytics: Analytics
}): ForwardMessage {
  return (roomId, messageId, toRoomId, input) =>
    tracked(
      analytics,
      { name: 'message_forwarded', roomId, toRoomId, input },
      () => messageSender.saveForward(roomId, messageId, toRoomId),
      errorCode => ({ name: 'message_forward_failed', roomId, errorCode })
    )
}

export type FetchPins = (roomId: string) => Promise<RoomPins>

export function makeFetchPins({
  chatRepository
}: {
  chatRepository: Pick<ChatRepository, 'fetchPins'>
}): FetchPins {
  return roomId => chatRepository.fetchPins(roomId)
}

export type SetPinned = (
  roomId: string,
  messageIds: readonly string[],
  isPinned: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Pins messages for every member of the room, or unpins them, in one update. */
export function makeSetPinned({
  chatRepository,
  analytics
}: {
  chatRepository: Pick<ChatRepository, 'savePinned'>
  analytics: Analytics
}): SetPinned {
  return (roomId, messageIds, isPinned, input) =>
    tracked(
      analytics,
      {
        name: 'message_pinned',
        roomId,
        isPinned,
        count: messageIds.length,
        input
      },
      () => chatRepository.savePinned(roomId, messageIds, isPinned),
      errorCode => ({ name: 'message_pin_failed', roomId, errorCode })
    )
}

export type FetchSavedMessages = () => Promise<readonly SavedMessage[]>

export function makeFetchSavedMessages({
  accountPrefs
}: {
  accountPrefs: Pick<AccountPrefs, 'fetchSavedMessages'>
}): FetchSavedMessages {
  return () => accountPrefs.fetchSavedMessages()
}

export type SetSaved = (
  roomId: string,
  messageId: string,
  isSaved: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Saves a message for the user alone (account data), or forgets it. */
export function makeSetSaved({
  accountPrefs,
  analytics
}: {
  accountPrefs: Pick<AccountPrefs, 'saveSavedMessage'>
  analytics: Analytics
}): SetSaved {
  return (roomId, messageId, isSaved, input) =>
    tracked(
      analytics,
      { name: 'message_saved', roomId, isSaved, input },
      () => accountPrefs.saveSavedMessage(roomId, messageId, isSaved),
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
  timelines,
  analytics
}: {
  timelines: Pick<Timelines, 'fetchMessageVersions'>
  analytics: Analytics
}): FetchMessageVersions {
  return async (roomId, messageId, input) => {
    const versions = await timelines.fetchMessageVersions(roomId, messageId)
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
  timelines,
  analytics
}: {
  timelines: Pick<Timelines, 'fetchMessageReaders'>
  analytics: Analytics
}): FetchMessageReaders {
  return async (roomId, messageId, input) => {
    const readers = await timelines.fetchMessageReaders(roomId, messageId)
    analytics.track({
      name: 'message_readers_opened',
      roomId,
      readerCount: readers.length,
      input
    })
    return readers
  }
}
