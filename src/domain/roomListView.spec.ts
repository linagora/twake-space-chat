import { aRoom } from '@/test/builders'

import { type UnreadCount } from './readState'
import { type Room } from './room'
import { isInView } from './roomListView'

const entry = (
  room: Parameters<typeof aRoom>[0]
): { room: Room; unread: UnreadCount } => ({
  room: aRoom(room),
  unread: { unreadCount: 0, mentionCount: 0 }
})

describe('isInView', () => {
  const space = entry({ id: '!s', isSpace: true, kind: 'broadcast' })

  it('never lists a space as a Broadcast, even with a posting level', () => {
    expect(isInView(space, 'broadcasts', [space])).toBe(false)
    const page = entry({ isPage: true })
    expect(isInView(page, 'broadcasts', [page])).toBe(true)
  })

  const unread = (
    id: string,
    unreadCount: number
  ): { room: Room; unread: UnreadCount } => ({
    room: aRoom({ id }),
    unread: { unreadCount, mentionCount: 0 }
  })

  it('does not list a read room in Unread', () => {
    const room = unread('!a', 0)
    expect(isInView(room, 'unread', [room])).toBe(false)
  })

  it('lists an unread room in Unread', () => {
    const room = unread('!a', 2)
    expect(isInView(room, 'unread', [room])).toBe(true)
  })

  it('never lists a space in Unread', () => {
    expect(isInView(space, 'unread', [space])).toBe(false)
  })
})
