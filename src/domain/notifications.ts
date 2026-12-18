import { type ThreadFollow } from './threadFollow'

export type NotificationLevel = 'all' | 'mentions' | 'none'

export interface NotificationSettings {
  directMessages: 'all' | 'mentions'
  groups: 'all' | 'mentions'
  mentionsOfMe: boolean
  invitations: boolean
  memberEvents: boolean
  notices: boolean
}

export const DEFAULT_SETTINGS: NotificationSettings = {
  directMessages: 'all',
  groups: 'all',
  mentionsOfMe: true,
  invitations: true,
  memberEvents: false,
  notices: false
}

export interface IncomingMessage {
  isOwn: boolean
  isDirect: boolean
  isMention: boolean
  thread?: ThreadFollow
}

function isSilentThread({ thread, isMention }: IncomingMessage): boolean {
  if (!thread) return false
  return thread.isMuted || (!thread.isFollowing && !isMention)
}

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

export interface IncomingNotice extends IncomingMessage {
  roomId: string
  roomName: string
  messageId: string
  senderName: string
  text: string
  isAssistantRequest?: boolean
  isSilent?: boolean
}

export interface NotificationPreferences {
  browser: boolean
  sound: boolean
  showText: boolean
}

export type BrowserPermission = 'granted' | 'denied' | 'default' | 'unsupported'
