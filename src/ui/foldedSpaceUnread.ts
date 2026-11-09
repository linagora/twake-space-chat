import {
  computeTotalUnread,
  isUnread,
  type UnreadCount
} from '@/domain/readState'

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
 * own badge: it is not counted twice. A room marked unread under it, nothing
 * counted, gives the folded row the dot (D615).
 */
export function foldedSpaceEntry<T extends Counted>(node: Node<T>): T {
  const all = (n: Node<T>): T[] => [n.item, ...n.children.flatMap(all)]
  const counted = all(node).filter(
    entry =>
      entry === node.item || entry.room.isSpace || entry.tag !== 'favourite'
  )
  const total = computeTotalUnread(counted.map(entry => entry.unread))
  const isMarkedUnread =
    !isUnread(total) &&
    counted.some(entry => entry.unread.isMarkedUnread === true)
  return {
    ...node.item,
    unread: isMarkedUnread ? { ...total, isMarkedUnread } : total,
    silentCount: counted.reduce(
      (sum, entry) => sum + (entry.silentCount ?? 0),
      0
    )
  }
}
