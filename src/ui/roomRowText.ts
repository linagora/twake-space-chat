import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { describeEmote } from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import { findMatches } from '@/ds/Highlight/findMatches'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'

import { readDisplayPreferences, type ClockFormat } from './displayPreferences'
import { formatListTime, formatTime } from './format'
import { type useI18n } from './useI18n'

export function describeMute(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t']
): string | undefined {
  const level = entry.notificationLevel as NotificationLevel | undefined
  return level === 'mentions' || level === 'none'
    ? t(`info.level.${level}`)
    : undefined
}

export function describeLastMessage(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t'],
  lang: string,
  clock: ClockFormat = readDisplayPreferences().clock
): Pick<
  RoomRowProps,
  'sender' | 'preview' | 'isPreviewPlain' | 'tick' | 'media'
> {
  if (entry.room.isSpace) return {}
  const isDirect = entry.room.kind === 'direct'
  const reaction = entry.lastReaction
  if (reaction) {
    return {
      sender: isDirect ? undefined : reaction.senderName,
      preview: t('rooms.preview.reaction', { key: reaction.key })
    }
  }
  const last = entry.lastMessage as RoomListEntry['lastMessage'] | undefined
  if (!last) return {}
  return {
    media:
      last.kind === 'image' || last.kind === 'video' ? last.kind : undefined,
    sender:
      isDirect || last.isEmote
        ? undefined
        : last.isOwn
          ? t('common.you')
          : last.senderName,
    preview: last.isEmote
      ? describeEmote(last.senderName, last.text)
      : last.isCallThreadRoot
        ? t('call.threadRoot', {
            time: formatTime(last.sentAt, lang, clock)
          })
        : last.kind === 'text'
          ? last.text
          : last.text || t(`rooms.preview.${last.kind}`),
    ...(last.isFileName && !last.isEmote ? { isPreviewPlain: true } : {}),
    tick: last.tick
      ? { isRead: last.tick === 'read', label: t(`chat.${last.tick}`) }
      : undefined
  }
}

function shownInstant(entry: RoomListEntry): number {
  const last = entry.lastMessage as RoomListEntry['lastMessage'] | undefined
  return last?.sentAt ?? entry.lastActivityAt
}

function formatInstant(
  at: number,
  lang: string,
  clock: ClockFormat
): string | undefined {
  return at > 0 ? formatListTime(at, Date.now(), lang, clock) : undefined
}

export function describeTime(
  entry: RoomListEntry,
  lang: string,
  clock: ClockFormat
): string | undefined {
  return formatInstant(shownInstant(entry), lang, clock)
}

export function describeSpaceSummary(
  entry: RoomListEntry,
  roomCount: number,
  isFolded: boolean,
  t: ReturnType<typeof useI18n>['t']
): { text: string; unread?: string; mention?: string } {
  const { unreadCount, mentionCount } = entry.unread
  const text = t('rooms.spaceRooms', { smart_count: roomCount })
  if (!isFolded) return { text }
  return {
    text,
    unread:
      unreadCount > 0
        ? t('rooms.spaceUnread', { smart_count: unreadCount })
        : undefined,
    mention:
      mentionCount > 0
        ? t('activity.mentionCount', { smart_count: mentionCount })
        : undefined
  }
}

export function excerptAround(text: string, query: string): string {
  const first = findMatches(text, query)[0]?.[0] ?? 0
  const from = Math.max(0, first - 30)
  return (from > 0 ? '…' : '') + text.slice(from)
}
