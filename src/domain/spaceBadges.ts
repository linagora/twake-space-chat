import { type UnreadCount } from './readState'
import { type Room } from './room'

/** What the tab of a Twake Space space shows for Chat (ADR 010). */
export interface SpaceBadge {
  spaceId: string
  count: number
}

/**
 * What a room adds to the badge: its unread messages, as its row shows them
 * (`computeRoomUnread`). A muted room only tells its mentions, a room that
 * says nothing tells nothing.
 */
export function roomBadgeCount(unread: UnreadCount): number {
  return Math.max(unread.unreadCount, unread.mentionCount)
}

/**
 * One badge per space of the user: the unread messages of its own timeline
 * (a space is also a channel, D2), what the Chat tab of Twake Space shows
 * (D117). Its rooms and sub-spaces count in their own badge only.
 */
export function computeSpaceBadges(
  entries: readonly { room: Room; unread: UnreadCount }[]
): SpaceBadge[] {
  return entries
    .filter(({ room }) => room.isSpace && room.kind !== 'direct')
    .map(({ room, unread }) => ({
      spaceId: room.id,
      count: roomBadgeCount(unread)
    }))
}
