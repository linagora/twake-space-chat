import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'

import { type ClockFormat } from './displayPreferences'
import { formatListTime } from './format'
import { type useI18n } from './useI18n'

/**
 * Who wrote last in a room and what, the lines under its name, and its ticks
 * when it is the user's. Never the body of a message not decrypted.
 */
export function describeLastMessage(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t']
): Pick<RoomRowProps, 'sender' | 'preview' | 'tick'> {
  // Absent from a list kept by the last session, which holds no message
  const last = entry.lastMessage as RoomListEntry['lastMessage'] | undefined
  if (!last) return {}
  return {
    // Between two people, the name of the room says who
    sender:
      entry.room.kind === 'direct'
        ? undefined
        : last.isOwn
          ? t('common.you')
          : last.senderName,
    preview:
      last.kind === 'text'
        ? last.text
        : last.text || t(`rooms.preview.${last.kind}`),
    tick: last.tick
      ? { isRead: last.tick === 'read', label: t(`chat.${last.tick}`) }
      : undefined
  }
}

/**
 * When the last message was sent; when the room last moved for a list kept
 * by the last session, which holds no message. The order stays the one of
 * the last activity.
 */
export function describeTime(
  entry: RoomListEntry,
  lang: string,
  clock: ClockFormat
): string | undefined {
  const last = entry.lastMessage as RoomListEntry['lastMessage'] | undefined
  const at = last?.sentAt ?? entry.lastActivityAt
  return at > 0 ? formatListTime(at, Date.now(), lang, clock) : undefined
}
