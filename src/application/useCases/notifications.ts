import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type Notifier } from '@/application/ports/Notifier'
import { type RoomList } from '@/application/ports/RoomList'
import { buildActivity, type Activity } from '@/domain/activity'
import { isAfterDeletion } from '@/domain/deletedChats'
import {
  shouldNotify,
  type BrowserPermission,
  type IncomingNotice,
  type NotificationPreferences
} from '@/domain/notifications'

/**
 * Tells the user about the messages that deserve it (`shouldNotify`), unless
 * they are looking at that room. Returns the function that stops.
 * `onOpen`: what a click on a notification of the app does.
 */
export type WatchNotifications = (screen: {
  isRoomOnScreen: (roomId: string) => boolean
  /**
   * The page is hidden, so that the push worker shows the notification: the
   * sound still plays here, tab in the background or not (D240).
   */
  isShownByWorker?: () => boolean
  onOpen: (roomId: string, isAnswer: boolean) => void
  /** The space of a room, which Twake Space opens on a click (D114). */
  spaceOf?: (roomId: string) => string | undefined
  /** What the notification of a request to bring an assistant in says. */
  assistantRequestText?: string
}) => () => void

export function makeWatchNotifications(deps: {
  chatRepository: Pick<ChatRepository, 'subscribeToIncoming'>
  roomList: Pick<RoomList, 'fetchRoomFlags'>
  notificationRules: Pick<NotificationRules, 'fetchNotificationSettings'>
  notifier: Notifier
}): WatchNotifications {
  const { chatRepository, roomList, notificationRules, notifier } = deps

  const tell = async (
    notice: IncomingNotice,
    screen: Parameters<WatchNotifications>[0]
  ): Promise<void> => {
    if (screen.isRoomOnScreen(notice.roomId)) return
    const [flags, settings] = await Promise.all([
      roomList.fetchRoomFlags(notice.roomId),
      notificationRules.fetchNotificationSettings()
    ])
    if (!shouldNotify(notice, flags.notificationLevel, settings)) return
    const preferences = notifier.fetchPreferences()
    if (preferences.browser && !screen.isShownByWorker?.()) {
      const spaceId = screen.spaceOf?.(notice.roomId)
      notifier.show({
        title: notice.isDirect
          ? notice.senderName
          : `${notice.senderName} · ${notice.roomName}`,
        // Hidden on a shared screen: the person, never what they wrote
        body: notice.isAssistantRequest
          ? (screen.assistantRequestText ?? '')
          : preferences.showText
            ? notice.text
            : '',
        // The same message from two tabs, the push worker, or twice: once
        tag: notice.messageId,
        roomId: notice.roomId,
        ...(spaceId === undefined ? {} : { spaceId })
      })
    }
    if (preferences.sound) notifier.playSound()
  }

  return screen => {
    const stopIncoming = chatRepository.subscribeToIncoming(notice => {
      void tell(notice, screen)
    })
    // A click on any notification of the app, the push worker's included
    const stopOpen = notifier.subscribeToOpen(screen.onOpen)
    return () => {
      stopIncoming()
      stopOpen()
    }
  }
}

/**
 * A call rings the user (D106): a notification of the system unless they look
 * at the app, its ring unless they are in another call. The same tag as the
 * push worker's, so that one shows. Returns what stops both, when the ring
 * ends (answered, declined, or the call is over).
 */
export type TellIncomingCall = (call: {
  roomId: string
  /** The space of the room, if any (D114). */
  spaceId?: string
  title: string
  body: string
  /** The names of the buttons of its notification. */
  answerLabel: string
  declineLabel: string
  /** The ring told, when one is known. */
  ring?: { eventId: string; until: number }
  isOnScreen: boolean
  isInCall: boolean
}) => () => void

/** The tag of the notification of a call, shared with `public/push-sw.js`. */
export const callTag = (roomId: string): string => `call:${roomId}`

export function makeTellIncomingCall(deps: {
  notifier: Notifier
}): TellIncomingCall {
  const { notifier } = deps
  return call => {
    const tag = callTag(call.roomId)
    if (!call.isOnScreen && notifier.fetchPreferences().browser) {
      notifier.show({
        title: call.title,
        body: call.body,
        tag,
        roomId: call.roomId,
        answerLabel: call.answerLabel,
        declineLabel: call.declineLabel,
        ...(call.ring === undefined ? {} : { ring: call.ring }),
        ...(call.spaceId === undefined ? {} : { spaceId: call.spaceId })
      })
    }
    // A phone rings whatever the sound of the messages: « Do not disturb »
    // silences it, before this is called
    const stopRing = call.isInCall ? () => undefined : notifier.startRing()
    return () => {
      stopRing()
      notifier.close(tag)
    }
  }
}

export interface NotificationDevice {
  preferences: NotificationPreferences
  permission: BrowserPermission
}

export type FetchNotificationDevice = () => NotificationDevice

export function makeFetchNotificationDevice(deps: {
  notifier: Notifier
}): FetchNotificationDevice {
  return () => ({
    preferences: deps.notifier.fetchPreferences(),
    permission: deps.notifier.fetchPermission()
  })
}

/**
 * Saves the choices of this device. Switching browser notifications on asks
 * the permission (this runs on a click); refused, they stay off.
 */
export type SaveNotificationDevice = (
  preferences: NotificationPreferences,
  input: InputMethod
) => Promise<NotificationDevice>

export function makeSaveNotificationDevice(deps: {
  notifier: Notifier
  analytics: Analytics
}): SaveNotificationDevice {
  const { notifier, analytics } = deps

  return async (preferences, input) => {
    let permission = notifier.fetchPermission()
    if (preferences.browser && permission !== 'granted') {
      permission = await notifier.savePermissionRequest()
    }
    const saved = {
      ...preferences,
      browser: preferences.browser && permission === 'granted'
    }
    notifier.savePreferences(saved)
    analytics.track({
      name: 'notification_device_changed',
      browser: saved.browser,
      sound: saved.sound,
      showText: saved.showText,
      permission,
      input
    })
    return { preferences: saved, permission }
  }
}

export type FetchActivity = () => Promise<Activity>

/** The activity view: mentions and followed threads across the rooms. */
export function makeFetchActivity(deps: {
  chatRepository: Pick<ChatRepository, 'fetchActivity'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
}): FetchActivity {
  return async () => {
    const [{ mentions, threads, reactions, missedCalls }, deleted] =
      await Promise.all([
        deps.chatRepository.fetchActivity(),
        deps.accountPrefs.fetchDeletedChats()
      ])
    // Nothing from a chat the user deleted, before its deletion (D186)
    return buildActivity(
      mentions.filter(entry =>
        isAfterDeletion(deleted, entry.roomId, entry.message.sentAt)
      ),
      threads.filter(entry =>
        isAfterDeletion(
          deleted,
          entry.roomId,
          entry.thread.lastReply?.sentAt ?? 0
        )
      ),
      reactions.filter(entry =>
        isAfterDeletion(deleted, entry.roomId, entry.reactedAt)
      ),
      missedCalls.filter(entry =>
        isAfterDeletion(deleted, entry.roomId, entry.calledAt)
      )
    )
  }
}
