import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { describeEmote } from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import { splitShownUnread } from '@/domain/readState'
import { type SpaceNode } from '@/domain/spaceTree'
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
): Pick<RoomRowProps, 'sender' | 'preview' | 'tick' | 'media'> {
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
    tick: last.tick
      ? { isRead: last.tick === 'read', label: t(`chat.${last.tick}`) }
      : undefined
  }
}

/**
 * The instant the time of a row tells: when the last message was sent, or
 * when the room last moved for a list kept by the last session, which holds
 * no message. The one decision behind `describeTime` and `describeSpaceTime`.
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

/** The most recent instant among a space and all it holds, sub-spaces too. */
function latestInstant(node: SpaceNode<RoomListEntry>): number {
  return Math.max(shownInstant(node.item), ...node.children.map(latestInstant))
}

/**
 * The time on the row of a space: the one of the most recent message among
 * the space and the rooms under it, sub-spaces included. A space sits in the
 * list where its newest channel would (D190); with its own time it read as
 * older than the rows around it.
 *
 * Walks the tree under the node, each call. A pure function of the node, no
 * React involved.
 *
 * Used by: RoomList (`renderSpace`, for top spaces and sub-spaces).
 */
export function describeSpaceTime(
  node: SpaceNode<RoomListEntry>,
  lang: string,
  clock: ClockFormat
): string | undefined {
  // ponytail: each sub-space walks its own subtree again, so rooms x depth
  // of nesting; hand the instant up from the children if deep trees show up
  return formatInstant(latestInstant(node), lang, clock)
}

/**
 * The line under the name of a space (twake-on-matrix#3855): « 4 rooms »,
 * the rows under it in its card; folded, « 5 unread » too, the messages of
 * the main timelines its folded entry counts (`foldedSpaceEntry`). Open, its
 * rooms tell their own unread. A pure function of its arguments.
 *
 * Used by: RoomListRow (the row of a space).
 */
export function describeSpaceSummary(
  entry: RoomListEntry,
  roomCount: number,
  isFolded: boolean,
  t: ReturnType<typeof useI18n>['t']
): { text: string; unread?: string } {
  const { mainCount } = splitShownUnread(entry)
  return {
    text: t('rooms.spaceRooms', { smart_count: roomCount }),
    unread:
      isFolded && mainCount > 0
        ? t('rooms.spaceUnread', { smart_count: mainCount })
        : undefined
  }
}

/** A long message cut around its first match, so the row shows the words found. */
export function excerptAround(text: string, query: string): string {
  const first = findMatches(text, query)[0]?.[0] ?? 0
  const from = Math.max(0, first - 30)
  return (from > 0 ? '…' : '') + text.slice(from)
}
