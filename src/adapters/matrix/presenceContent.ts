import { type PresenceState } from '@/application/ports/Presence'

export interface PresenceContent {
  status_msg?: unknown
  presence?: unknown
  currently_active?: unknown
  last_active_ago?: unknown
}

export function toStatus(content: PresenceContent): string | null {
  const status = content.status_msg
  return typeof status === 'string' && status.trim() !== '' ? status : null
}

export function toPresenceState(content: PresenceContent): PresenceState {
  return {
    isOnline:
      content.presence === 'online' || content.currently_active === true,
    isAway: content.presence === 'unavailable',
    isDoNotDisturb: false,
    lastActiveAt:
      typeof content.last_active_ago === 'number'
        ? Date.now() - content.last_active_ago
        : null
  }
}
