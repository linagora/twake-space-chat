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
 * One badge per space of the user: the unread messages of the space itself
 * (a space is also a channel, D2) and of every room and sub-space under it.
 * A room in two spaces counts in both; direct rooms count in none.
 */
export function computeSpaceBadges(
  entries: readonly { room: Room; unread: UnreadCount }[]
): SpaceBadge[] {
  const spaces = new Map(
    entries
      .filter(entry => entry.room.isSpace && entry.room.kind !== 'direct')
      .map(entry => [entry.room.id, entry.room])
  )
  // The spaces of the user above a room, each once, whatever the loops
  const spacesAbove = (room: Room): Set<string> => {
    const found = new Set<string>()
    const pending = [...room.parentSpaceIds]
    for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
      const space = spaces.get(id)
      if (space === undefined || found.has(id)) continue
      found.add(id)
      pending.push(...space.parentSpaceIds)
    }
    found.delete(room.id)
    return found
  }
  const counts = new Map([...spaces.keys()].map(id => [id, 0]))
  for (const { room, unread } of entries) {
    if (room.kind === 'direct') continue
    const count = roomBadgeCount(unread)
    if (count === 0) continue
    const targets = spacesAbove(room)
    if (spaces.has(room.id)) targets.add(room.id)
    for (const id of targets) counts.set(id, (counts.get(id) ?? 0) + count)
  }
  return [...counts].map(([spaceId, count]) => ({ spaceId, count }))
}
