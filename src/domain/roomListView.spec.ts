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
    expect(isInView(space, 'broadcasts', null, [space])).toBe(false)
    const page = entry({ isPage: true })
    expect(isInView(page, 'broadcasts', null, [page])).toBe(true)
  })

  it('keeps the open room in Unread, never the open space', () => {
    const room = entry({ id: '!a' })
    expect(isInView(room, 'unread', '!a', [room])).toBe(true)
    expect(isInView(space, 'unread', '!s', [space])).toBe(false)
  })
})
