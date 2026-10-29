import { foldedSpaceEntry } from './foldedSpaceUnread'

const entry = (
  isSpace: boolean,
  unreadCount: number,
  mentionCount = 0,
  tag?: string
): {
  room: { id: string; isSpace: boolean }
  tag?: string
  unread: { unreadCount: number; mentionCount: number }
} => ({
  room: { id: '!r', isSpace },
  tag,
  unread: { unreadCount, mentionCount }
})
interface Node {
  item: E
  children: readonly Node[]
}
type E = ReturnType<typeof entry>
const node = (item: E, ...children: Node[]): Node => ({
  item,
  children
})

describe('foldedSpaceEntry', () => {
  it('sums the rooms and the subspaces, with their mentions', () => {
    const tree = node(
      entry(true, 0),
      node(entry(false, 2)),
      node(entry(true, 0), node(entry(false, 3, 1)))
    )
    expect(foldedSpaceEntry(tree).unread).toEqual({
      unreadCount: 5,
      mentionCount: 1
    })
  })

  it('leaves out a favourite channel, shown in Favourites', () => {
    const tree = node(
      entry(true, 0),
      node(entry(false, 2)),
      node(entry(false, 4, 0, 'favourite'))
    )
    expect(foldedSpaceEntry(tree).unread.unreadCount).toBe(2)
  })
})
