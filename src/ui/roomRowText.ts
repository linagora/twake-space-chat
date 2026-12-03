import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { describeEmote } from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import { findMatches } from '@/ds/Highlight/findMatches'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'

import { readDisplayPreferences, type ClockFormat } from './displayPreferences'
import { formatListTime, formatTime } from './format'
import { type useI18n } from './useI18n'

/** The name of the icon of a muted room; none when it is not. */
export function describeMute(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t']
): string | undefined {
  // Absent from a list kept by an older session
  const level = entry.notificationLevel as NotificationLevel | undefined
  return level === 'mentions' || level === 'none'
    ? t(`info.level.${level}`)
    : undefined
}

/**
 * Who wrote last in a room and what, the lines under its name, and its ticks
 * when it is the user's. Never the body of a message not decrypted.
 */
export function describeLastMessage(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t'],
  lang: string,
  clock: ClockFormat = readDisplayPreferences().clock
): Pick<
  RoomRowProps,
  'sender' | 'preview' | 'isPreviewPlain' | 'tick' | 'media'
> {
  // A space is no conversation in Chat alone: its card no longer shows the
  // messages of its room, nor does its row (D170)
  if (entry.room.isSpace) return {}
  const isDirect = entry.room.kind === 'direct'
  // Someone reacted to a message of the user since: said in its place
  const reaction = entry.lastReaction
  if (reaction) {
    return {
      sender: isDirect ? undefined : reaction.senderName,
      preview: t('rooms.preview.reaction', { key: reaction.key })
    }
  }
  // Absent from a list kept by the last session, which holds no message
  const last = entry.lastMessage as RoomListEntry['lastMessage'] | undefined
  if (!last) return {}
  return {
    media:
      last.kind === 'image' || last.kind === 'video' ? last.kind : undefined,
    // Between two people, the name of the room says who
    sender:
      isDirect || last.isEmote
        ? undefined
        : last.isOwn
          ? t('common.you')
          : last.senderName,
    preview: last.isEmote
      ? describeEmote(last.senderName, last.text)
      : last.isCallThreadRoot
        ? // The time of the event, in the zone and clock of the reader
          t('call.threadRoot', {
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

/**
 * The instant the time of a row tells: when the last message was sent, or
 * when the room last moved for a list kept by the last session, which holds
 * no message.
 */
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

/**
 * The time on the row of a room: when its last message was sent (see
 * `shownInstant`). The order stays the one of the last activity.
 *
 * Used by: RoomList (rows of rooms), QuickSwitcher.
 */
export function describeTime(
  entry: RoomListEntry,
  lang: string,
  clock: ClockFormat
): string | undefined {
  return formatInstant(shownInstant(entry), lang, clock)
}

/**
 * The line under the name of a space (twake-on-matrix#3855, option A):
 * « 4 rooms », the rows under it in its card; folded, « 5 unread » and « @ »
 * too, read from the counts its folded entry sums (`foldedSpaceEntry`): the
 * main timelines and the replies of followed threads, rooms that count
 * nothing left out, as the totals of the list. Open, its rooms tell their
 * own unread. A pure function of its arguments.
 *
 * Used by: RoomListRow (the row of a space).
 */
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

/** A long message cut around its first match, so the row shows the words found. */
export function excerptAround(text: string, query: string): string {
  const first = findMatches(text, query)[0]?.[0] ?? 0
  const from = Math.max(0, first - 30)
  return (from > 0 ? '…' : '') + text.slice(from)
}
