import { type ThreadFollow } from './threadFollow'

/**
 * What a room tells the user about: every message, only mentions of them
 * (« muted »), or nothing at all.
 */
export type NotificationLevel = 'all' | 'mentions' | 'none'

/** The defaults of the account, for rooms without their own level. */
export interface NotificationSettings {
  /** Direct messages: every message, or only mentions. */
  directMessages: 'all' | 'mentions'
  /** Group rooms and channels. */
  groups: 'all' | 'mentions'
  /** Messages that name the user (display name, user id). */
  mentionsOfMe: boolean
  /** Invitations to a room. */
  invitations: boolean
  /** Joins, leaves and profile changes of the members. */
  memberEvents: boolean
  /** Notices, what bots send without wanting an answer. */
  notices: boolean
}

export const DEFAULT_SETTINGS: NotificationSettings = {
  directMessages: 'all',
  groups: 'all',
  // The defaults of the Matrix spec
  mentionsOfMe: true,
  invitations: true,
  memberEvents: false,
  notices: false
}

export interface IncomingMessage {
  isOwn: boolean
  isDirect: boolean
  /** The message names the user, or the whole room. */
  isMention: boolean
  /** A reply in a thread: whether the user follows it (D60). */
  thread?: ThreadFollow
}

/**
 * As the unread count (D60): a muted thread says nothing, an unfollowed one
 * only its mentions.
 */
function isSilentThread({ thread, isMention }: IncomingMessage): boolean {
  if (!thread) return false
  return thread.isMuted || (!thread.isFollowing && !isMention)
}

/**
 * The message deserves a notification: never one of the user, a mention
 * unless the room says nothing at all (a muted room still tells mentions),
 * any other message by the level of the room, else by the account default.
 */
export function shouldNotify(
  message: IncomingMessage,
  level: NotificationLevel,
  settings: NotificationSettings
): boolean {
  if (message.isOwn || level === 'none' || isSilentThread(message)) {
    return false
  }
  if (message.isMention) return true
  if (level === 'mentions') return false
  return (
    (message.isDirect ? settings.directMessages : settings.groups) === 'all'
  )
}

/** A message that just arrived, as the notifications see it. */
export interface IncomingNotice extends IncomingMessage {
  roomId: string
  roomName: string
  messageId: string
  senderName: string
  /** Empty for a message that cannot be read. */
  text: string
  /** Not a message: a request to bring an assistant in, which the screen words. */
  isAssistantRequest?: boolean
  /** Sent without sound (`app.twake.chat.silent`): shown, but no sound plays. */
  isSilent?: boolean
}

/** What this device does with notifications, chosen by the user. */
export interface NotificationPreferences {
  /** Notifications of the browser (asks the permission when switched on). */
  browser: boolean
  sound: boolean
  /** The text of the message in the notification; off: only who wrote. */
  showText: boolean
}

export type BrowserPermission = 'granted' | 'denied' | 'default' | 'unsupported'
