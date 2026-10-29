import { computeTotalUnread, type UnreadCount } from '@/domain/readState'

interface Node<T> {
  item: T
  children: readonly Node<T>[]
}

interface Counted {
  room: { id: string; isSpace: boolean }
  tag?: string | null
  unread: UnreadCount
  silentCount?: number
}

/**
 * What a folded space row shows: its own unread and that of the rooms under
 * it, subspaces included. A favourite channel shows in Favourites with its
 * own badge: it is not counted twice.
 */
export function foldedSpaceEntry<T extends Counted>(node: Node<T>): T {
  const all = (n: Node<T>): T[] => [n.item, ...n.children.flatMap(all)]
  const counted = all(node).filter(
    entry =>
      entry === node.item || entry.room.isSpace || entry.tag !== 'favourite'
  )
  return {
    ...node.item,
    unread: computeTotalUnread(counted.map(entry => entry.unread)),
    silentCount: counted.reduce(
      (sum, entry) => sum + (entry.silentCount ?? 0),
      0
    )
  }
}
