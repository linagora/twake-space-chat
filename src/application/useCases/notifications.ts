import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type Notifier } from '@/application/ports/Notifier'
import { type RoomList } from '@/application/ports/RoomList'
import { buildActivity, type Activity } from '@/domain/activity'
import { isAfterDeletion } from '@/domain/deletedChats'
import { ignoreExpected } from '@/domain/expected'
import {
  shouldNotify,
  type BrowserPermission,
  type IncomingNotice,
  type NotificationPreferences
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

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

/** The system notification of a message, as the preferences show it. */
function notificationOf(
  notice: IncomingNotice,
  preferences: NotificationPreferences,
  screen: Parameters<WatchNotifications>[0]
): Parameters<Notifier['show']>[0] {
  const spaceId = screen.spaceOf?.(notice.roomId)
  return {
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
    ...(notice.isSilent ? { silent: true } : {}),
    ...(spaceId === undefined ? {} : { spaceId })
  }
}

/** The message deserves a notice here: the screen, the master rule, the room. */
async function isTold(
  deps: Pick<
    Parameters<typeof makeWatchNotifications>[0],
    'roomList' | 'notificationRules'
  >,
  notice: IncomingNotice,
  screen: Parameters<WatchNotifications>[0]
): Promise<boolean> {
  const { roomList, notificationRules } = deps
  if (screen.isRoomOnScreen(notice.roomId)) return false
  // The master push rule: nothing here either, whatever the room
  if (await notificationRules.fetchDoNotDisturb()) return false
  const [flags, settings] = await Promise.all([
    roomList.fetchRoomFlags(notice.roomId),
    notificationRules.fetchNotificationSettings()
  ])
  // « Desktop notifications » off: no notification, no sound, whatever the
  // level; the counts are not touched (they never read this flag)
  return (
    flags.desktop !== false &&
    shouldNotify(notice, flags.notificationLevel, settings)
  )
}

export function makeWatchNotifications(deps: {
  chatRepository: Pick<ChatRepository, 'subscribeToIncoming'>
  roomList: Pick<RoomList, 'fetchRoomFlags'>
  notificationRules: Pick<
    NotificationRules,
    'fetchNotificationSettings' | 'fetchDoNotDisturb'
  >
  notifier: Notifier
}): WatchNotifications {
  const { chatRepository, notifier } = deps

  const tell = async (
    notice: IncomingNotice,
    screen: Parameters<WatchNotifications>[0]
  ): Promise<void> => {
    if (!(await isTold(deps, notice, screen))) return
    const preferences = notifier.fetchPreferences()
    if (preferences.browser && !screen.isShownByWorker?.()) {
      notifier.show(notificationOf(notice, preferences, screen))
    }
    if (preferences.sound && !notice.isSilent) notifier.playSound()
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
  notificationRules: Pick<NotificationRules, 'fetchDoNotDisturb'>
}): TellIncomingCall {
  const { notifier, notificationRules } = deps
  return call => {
    const tag = callTag(call.roomId)
    let stops: (() => void) | undefined
    let isStopped = false
    const start = (): void => {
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
      stops = call.isInCall ? () => undefined : notifier.startRing()
    }
    // « Do not disturb » (the master push rule) silences it; a rule that
    // cannot be read counts as off: a call is never missed for that
    const startUnlessSilenced = async (): Promise<void> => {
      let isOn = false
      try {
        isOn = await notificationRules.fetchDoNotDisturb()
      } catch (error) {
        ignoreExpected(
          error,
          'an unreadable rule counts as off, a call is never missed'
        )
        // off
      }
      if (!isOn && !isStopped) start()
    }
    void startUnlessSilenced()
    return () => {
      isStopped = true
      stops?.()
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
 * the permission (this runs on a click). The wish of the user is kept whatever
 * the answer: a refusal leaves `browser: true` saved, so that notifications
 * start once the user unblocks the browser. They work only when the wish is on
 * AND the permission is granted (`syncWebPush`, `BrowserNotifier.show`).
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
    const saved = preferences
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

export type ShowTestNotification = (
  title: string,
  body: string
) => Promise<void>

/**
 * Shows a system notification at once, so that the user sees the system
 * really shows one (Settings › On this device). Like a message, with the sound
 * of the system, but tied to no room: its empty `roomId` opens nothing on a
 * click.
 */
export function makeShowTestNotification(deps: {
  notifier: Notifier
}): ShowTestNotification {
  return (title, body) => {
    deps.notifier.show({
      title,
      body,
      tag: 'test-notification',
      roomId: ''
    })
    return Promise.resolve()
  }
}

export type SaveDoNotDisturb = (
  isOn: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** « Do not disturb »: the master push rule of the account. */
export function makeSaveDoNotDisturb(deps: {
  notificationRules: Pick<NotificationRules, 'saveDoNotDisturb'>
}): SaveDoNotDisturb {
  const { notificationRules } = deps
  // ponytail: `input` is for the screen's own event; nothing to track here
  return isOn => notificationRules.saveDoNotDisturb(isOn)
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
