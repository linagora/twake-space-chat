import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

// ponytail: the info panel still imports it from here; its lot moves it

export type SetNotificationLevel = (
  roomId: string,
  level: NotificationLevel,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** The notifications of a room: every message, mentions only, or nothing. */
export function makeSetNotificationLevel(deps: {
  chatRepository: Pick<ChatRepository, 'saveNotificationLevel'>
  analytics: Analytics
}): SetNotificationLevel {
  const { chatRepository, analytics } = deps

  return (roomId, level, input) =>
    tracked(
      analytics,
      { name: 'room_notifications_changed', roomId, level, input },
      () => chatRepository.saveNotificationLevel(roomId, level),
      errorCode => ({ name: 'room_notifications_failed', roomId, errorCode }),
      () => ({ name: 'room_notifications_succeeded', roomId })
    )
}

export type SetRoomTag = (
  roomId: string,
  tag: RoomTag | null,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Files a room among the favourites, at the bottom (low priority), or back by its kind. */
export function makeSetRoomTag(deps: {
  chatRepository: Pick<ChatRepository, 'saveRoomTag'>
  analytics: Analytics
}): SetRoomTag {
  const { chatRepository, analytics } = deps
  return (roomId, tag, input) =>
    tracked(
      analytics,
      {
        name: 'room_tag_changed',
        roomId,
        tag: tag ?? 'none',
        input
      },
      () => chatRepository.saveRoomTag(roomId, tag),
      errorCode => ({
        name: 'room_tag_failed',
        roomId,
        errorCode
      })
    )
}

export type FetchNotificationSettings = () => Promise<NotificationSettings>

export function makeFetchNotificationSettings(deps: {
  chatRepository: Pick<ChatRepository, 'fetchNotificationSettings'>
}): FetchNotificationSettings {
  return () => deps.chatRepository.fetchNotificationSettings()
}

export type SaveNotificationSettings = (
  settings: NotificationSettings,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** The defaults of the account: direct and group rooms. */
export function makeSaveNotificationSettings(deps: {
  chatRepository: Pick<ChatRepository, 'saveNotificationSettings'>
  analytics: Analytics
}): SaveNotificationSettings {
  const { chatRepository, analytics } = deps
  return (settings, input) =>
    tracked(
      analytics,
      {
        name: 'notification_settings_changed',
        directMessages: settings.directMessages,
        groups: settings.groups,
        mentionsOfMe: settings.mentionsOfMe,
        invitations: settings.invitations,
        memberEvents: settings.memberEvents,
        notices: settings.notices,
        input
      },
      () => chatRepository.saveNotificationSettings(settings),
      errorCode => ({
        name: 'notification_settings_failed',
        errorCode
      })
    )
}

export type FetchPrivateReceipts = () => Promise<boolean>

export function makeFetchPrivateReceipts(deps: {
  chatRepository: Pick<ChatRepository, 'fetchPrivateReceipts'>
}): FetchPrivateReceipts {
  return () => deps.chatRepository.fetchPrivateReceipts()
}

export type SavePrivateReceipts = (
  isPrivate: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

export function makeSavePrivateReceipts(deps: {
  chatRepository: Pick<ChatRepository, 'savePrivateReceipts'>
  analytics: Analytics
}): SavePrivateReceipts {
  const { chatRepository, analytics } = deps
  return (isPrivate, input) =>
    tracked(
      analytics,
      { name: 'private_receipts_changed', isPrivate, input },
      () => chatRepository.savePrivateReceipts(isPrivate),
      errorCode => ({
        name: 'private_receipts_failed',
        errorCode
      })
    )
}
