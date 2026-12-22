import { type UnreadCount } from './readState'
import { findSpaceGeneral, type Room } from './room'

export interface SpaceBadge {
  spaceId: string
  count: number
}

export function roomBadgeCount(unread: UnreadCount): number {
  return Math.max(unread.unreadCount, unread.mentionCount)
}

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
