import {
  computeTotalUnread,
  isUnread,
  type ThreadUnread,
  type UnreadCount
} from '@/domain/readState'

interface Node<T> {
  item: T
  children: readonly Node<T>[]
}

interface Counted extends ThreadUnread {
  room: { id: string; isSpace: boolean }
  tag?: string | null
  unread: UnreadCount
  silentCount?: number
}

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
  const sum = (
    key: 'silentCount' | 'threadCount' | 'silentThreadCount'
  ): number => counted.reduce((all, entry) => all + (entry[key] ?? 0), 0)
  return {
    ...node.item,
    unread: isMarkedUnread ? { ...total, isMarkedUnread } : total,
    silentCount: sum('silentCount'),
    threadCount: sum('threadCount'),
    silentThreadCount: sum('silentThreadCount')
  }
}
