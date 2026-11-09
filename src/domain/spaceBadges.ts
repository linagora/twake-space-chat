import { type UnreadCount } from './readState'
import { findSpaceGeneral, type Room } from './room'

/** What the tab of a Twake Space space shows for Chat (ADR 010). */
export interface SpaceBadge {
  spaceId: string
  count: number
}

/**
 * What a room adds to the badge: its unread messages, as its row shows them
 * (`computeRoomUnread`). A muted room only tells its mentions, a room that
 * says nothing tells nothing, nor a room only marked unread: its dot is no
 * count (D615).
 */
export function roomBadgeCount(unread: UnreadCount): number {
  return Math.max(unread.unreadCount, unread.mentionCount)
}

/**
 * One badge per space of the user: the unread messages of the room its Chat
 * tab shows in Twake Space, its General room (D132), or its own timeline
 * while it has none (a space is also a channel, D2). Its other rooms and
 * sub-spaces, reached from Chat only, count in none.
 */
export function computeSpaceBadges(
  entries: readonly { room: Room; unread: UnreadCount }[]
): SpaceBadge[] {
  const rooms = entries.map(({ room }) => room)
  const unreadOf = new Map(entries.map(({ room, unread }) => [room.id, unread]))
  return entries
    .filter(({ room }) => room.isSpace && room.kind !== 'direct')
    .map(({ room, unread }) => {
      const general = findSpaceGeneral(rooms, room.id)
      return {
        spaceId: room.id,
        count: roomBadgeCount((general && unreadOf.get(general.id)) ?? unread)
      }
    })
}
