import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type RoomList } from '@/application/ports/RoomList'
import { type ComposerStyle } from '@/domain/composerStyle'
import { withHiddenBuiltins, type Folder } from '@/domain/folders'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type ScribePrompt } from '@/domain/scribe'

import { type MarkRoomAsRead } from './markRoomAsRead'
import { dropMuteEnd } from './roomNotificationPrefs'
import { tracked } from './tracked'

// ponytail: the info panel still imports it from here; its lot moves it

export type SetNotificationLevel = (
  roomId: string,
  level: NotificationLevel,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** The notifications of a room: every message, mentions only, or nothing. */
export function makeSetNotificationLevel(deps: {
  notificationRules: Pick<NotificationRules, 'saveNotificationLevel'>
  roomList: Pick<RoomList, 'fetchRoomFlags' | 'saveRoomNotificationPrefs'>
  analytics: Analytics
}): SetNotificationLevel {
  const { notificationRules, roomList, analytics } = deps

  return (roomId, level, input) =>
    tracked(
      analytics,
      { name: 'room_notifications_changed', roomId, level, input },
      async () => {
        const saved = await notificationRules.saveNotificationLevel(
          roomId,
          level
        )
        // « All messages » ends a timed mute
        return saved.ok && level === 'all'
          ? dropMuteEnd(roomList, roomId)
          : saved
      },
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
  roomList: Pick<RoomList, 'saveRoomTag'>
  analytics: Analytics
}): SetRoomTag {
  const { roomList, analytics } = deps
  return (roomId, tag, input) =>
    tracked(
      analytics,
      {
        name: 'room_tag_changed',
        roomId,
        tag: tag ?? 'none',
        input
      },
      () => roomList.saveRoomTag(roomId, tag),
      errorCode => ({
        name: 'room_tag_failed',
        roomId,
        errorCode
      })
    )
}

export type SetRoomFolder = (
  roomId: string,
  folder: string,
  isIn: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Puts a room in a folder of the user, or takes it out (D237). */
export function makeSetRoomFolder(deps: {
  roomList: Pick<RoomList, 'saveRoomFolder'>
  analytics: Analytics
}): SetRoomFolder {
  const { roomList, analytics } = deps
  return (roomId, folder, isIn, input) =>
    tracked(
      analytics,
      { name: 'room_folder_changed', roomId, isIn, input },
      () => roomList.saveRoomFolder(roomId, folder, isIn),
      errorCode => ({ name: 'room_folder_failed', roomId, errorCode })
    )
}

export type FetchFolders = () => Promise<readonly Folder[]>

/** The folders of the user in their order, with their rules (D348). */
export function makeFetchFolders(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchFolders'>
}): FetchFolders {
  return () => deps.accountPrefs.fetchFolders()
}

export type SaveFolders = (
  folders: readonly Folder[],
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/**
 * Saves every folder at once: their order, kinds, exclusions, emoji and
 * colour (D348). The chats picked one by one stay tags (`setRoomFolder`).
 */
export function makeSaveFolders(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveFolders'>
  analytics: Analytics
}): SaveFolders {
  const { accountPrefs, analytics } = deps
  return (folders, input) =>
    tracked(
      analytics,
      { name: 'folders_saved', count: folders.length, input },
      // The built-ins left out are saved hidden (D354)
      () => accountPrefs.saveFolders(withHiddenBuiltins(folders)),
      errorCode => ({ name: 'folders_failed', errorCode })
    )
}

export type FetchNotificationSettings = () => Promise<NotificationSettings>

export function makeFetchNotificationSettings(deps: {
  notificationRules: Pick<NotificationRules, 'fetchNotificationSettings'>
}): FetchNotificationSettings {
  return () => deps.notificationRules.fetchNotificationSettings()
}

export type SaveNotificationSettings = (
  settings: NotificationSettings,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** The defaults of the account: direct and group rooms. */
export function makeSaveNotificationSettings(deps: {
  notificationRules: Pick<NotificationRules, 'saveNotificationSettings'>
  analytics: Analytics
}): SaveNotificationSettings {
  const { notificationRules, analytics } = deps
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
      () => notificationRules.saveNotificationSettings(settings),
      errorCode => ({
        name: 'notification_settings_failed',
        errorCode
      })
    )
}

export type FetchPrivateReceipts = () => Promise<boolean>

export function makeFetchPrivateReceipts(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchPrivateReceipts'>
}): FetchPrivateReceipts {
  return () => deps.accountPrefs.fetchPrivateReceipts()
}

export type SavePrivateReceipts = (
  isPrivate: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

export function makeSavePrivateReceipts(deps: {
  accountPrefs: Pick<AccountPrefs, 'savePrivateReceipts'>
  analytics: Analytics
}): SavePrivateReceipts {
  const { accountPrefs, analytics } = deps
  return (isPrivate, input) =>
    tracked(
      analytics,
      { name: 'private_receipts_changed', isPrivate, input },
      () => accountPrefs.savePrivateReceipts(isPrivate),
      errorCode => ({
        name: 'private_receipts_failed',
        errorCode
      })
    )
}

export type FetchAutoplay = () => Promise<boolean | null>

export function makeFetchAutoplay(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchAutoplay'>
}): FetchAutoplay {
  return () => deps.accountPrefs.fetchAutoplay()
}

export type SaveAutoplay = (
  isAutoplay: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

export function makeSaveAutoplay(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveAutoplay'>
  analytics: Analytics
}): SaveAutoplay {
  const { accountPrefs, analytics } = deps
  return (isAutoplay, input) =>
    tracked(
      analytics,
      { name: 'autoplay_changed', isAutoplay, input },
      () => accountPrefs.saveAutoplay(isAutoplay),
      errorCode => ({ name: 'autoplay_failed', errorCode })
    )
}

export type FetchAutoTranslate = () => Promise<ScribePrompt | null>

/** The language of the automatic translation; null: off, the default (D617). */
export function makeFetchAutoTranslate(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchAutoTranslate'>
}): FetchAutoTranslate {
  return () => deps.accountPrefs.fetchAutoTranslate()
}

export type SaveAutoTranslate = (
  prompt: ScribePrompt | null,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Turns the automatic translation on into `prompt`, or off with null (D617). */
export function makeSaveAutoTranslate(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveAutoTranslate'>
  analytics: Analytics
}): SaveAutoTranslate {
  const { accountPrefs, analytics } = deps
  return (prompt, input) =>
    tracked(
      analytics,
      { name: 'auto_translate_changed', prompt, input },
      () => accountPrefs.saveAutoTranslate(prompt),
      errorCode => ({ name: 'auto_translate_failed', errorCode })
    )
}

export type FetchComposerStyle = () => Promise<ComposerStyle>

/** The composer of the account: the new one until the user chose (D681). */
export function makeFetchComposerStyle(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchComposerStyle'>
}): FetchComposerStyle {
  return () => deps.accountPrefs.fetchComposerStyle()
}

export type SaveComposerStyle = (
  style: ComposerStyle,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Keeps the composer chosen in the account data (D681). */
export function makeSaveComposerStyle(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveComposerStyle'>
  analytics: Analytics
}): SaveComposerStyle {
  const { accountPrefs, analytics } = deps
  return (style, input) =>
    tracked(
      analytics,
      { name: 'composer_style_changed', style, input },
      () => accountPrefs.saveComposerStyle(style),
      errorCode => ({ name: 'composer_style_failed', errorCode })
    )
}

export type UndeleteChat = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Undoes `deleteChat`: the history and the room come back (D186). */
export function makeUndeleteChat(deps: {
  accountPrefs: Pick<AccountPrefs, 'removeDeletedChat'>
  analytics: Analytics
}): UndeleteChat {
  const { accountPrefs, analytics } = deps
  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'chat_delete_undone', roomId, input },
      () => accountPrefs.removeDeletedChat(roomId),
      errorCode => ({ name: 'chat_delete_undo_failed', roomId, errorCode })
    )
}

export type DeleteChat = (
  roomId: string,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/**
 * Deletes the conversation for the user alone, without leaving it (D186):
 * its history up to now is hidden and the room leaves the list until a
 * newer message arrives. The other members keep it.
 */
export function makeDeleteChat(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveDeletedChat'>
  roomList: Pick<RoomList, 'fetchRoomList'>
  analytics: Analytics
  /** The room is read too: no unread left in the badge of a hidden chat. */
  markRoomAsRead: MarkRoomAsRead
  now?: () => number
}): DeleteChat {
  const {
    accountPrefs,
    roomList,
    analytics,
    markRoomAsRead,
    now = Date.now
  } = deps
  return (roomId, input) =>
    tracked(
      analytics,
      { name: 'chat_deleted', roomId, input },
      async () => {
        // The clock of the server may run ahead of this one
        const last =
          (await roomList.fetchRoomList()).find(item => item.room.id === roomId)
            ?.lastActivityAt ?? 0
        const saved = await accountPrefs.saveDeletedChat(
          roomId,
          Math.max(now(), last)
        )
        // Best effort: the chat is deleted either way
        if (saved.ok) await markRoomAsRead(roomId, input)
        return saved
      },
      errorCode => ({ name: 'chat_delete_failed', roomId, errorCode })
    )
}
