import { aRoom } from '@/test/builders'

import { type UnreadCount } from './readState'
import { type Room } from './room'
import { computeSpaceBadges, roomBadgeCount } from './spaceBadges'

const entry = (
  id: string,
  unread: Partial<UnreadCount>,
  options: Partial<Pick<Room, 'isSpace' | 'kind' | 'parentSpaceIds'>> = {}
): { room: Room; unread: UnreadCount } => ({
  room: aRoom({ id, name: id, ...options }),
  unread: { unreadCount: 0, mentionCount: 0, ...unread }
})

const space = (
  id: string,
  unread: Partial<UnreadCount> = {},
  parentSpaceIds: readonly string[] = []
): { room: Room; unread: UnreadCount } =>
  entry(id, unread, { isSpace: true, parentSpaceIds })

describe('roomBadgeCount', () => {
  it('counts the unread messages, or the mentions of a muted room', () => {
    expect(roomBadgeCount({ unreadCount: 4, mentionCount: 1 })).toBe(4)
    // computeRoomUnread leaves only the mentions of a muted room
    expect(roomBadgeCount({ unreadCount: 0, mentionCount: 2 })).toBe(2)
    expect(roomBadgeCount({ unreadCount: 0, mentionCount: 0 })).toBe(0)
  })
})

describe('computeSpaceBadges', () => {
  const general = (
    id: string,
    spaceId: string,
    unread: Partial<UnreadCount>
  ): { room: Room; unread: UnreadCount } => ({
    room: aRoom({
      id,
      name: 'General',
      alias: `#twake-space-${spaceId}-general:localhost`,
      parentSpaceIds: [spaceId]
    }),
    unread: { unreadCount: 0, mentionCount: 0, ...unread }
  })

  it('counts the General room of a space, its Chat tab, alone (D132)', () => {
    expect(
      computeSpaceBadges([
        space('!design', { unreadCount: 1 }),
        general('!general', '!design', { unreadCount: 2 }),
        entry('!other', { unreadCount: 5 }, { parentSpaceIds: ['!design'] })
      ])
    ).toEqual([{ spaceId: '!design', count: 2 }])
  })

  it('counts the timeline of a space without General, not its rooms', () => {
    expect(
      computeSpaceBadges([
        space('!design', { unreadCount: 1 }),
        entry('!room', { unreadCount: 5 }, { parentSpaceIds: ['!design'] }),
        space('!sub', { mentionCount: 2 }, ['!design']),
        space('!ops')
      ])
    ).toEqual([
      { spaceId: '!design', count: 1 },
      { spaceId: '!sub', count: 2 },
      { spaceId: '!ops', count: 0 }
    ])
  })

  it('takes the General of its own space only', () => {
    expect(
      computeSpaceBadges([
        space('!a'),
        general('!general-b', '!b', { unreadCount: 4 }),
        entry('!aliased', { unreadCount: 3 }, { parentSpaceIds: ['!a'] })
      ])
    ).toEqual([{ spaceId: '!a', count: 0 }])
  })

  it('leaves out rooms and direct rooms', () => {
    expect(
      computeSpaceBadges([
        space('!a'),
        entry('!room', { unreadCount: 3 }),
        entry('!dm', { unreadCount: 5 }, { kind: 'direct', isSpace: true })
      ])
    ).toEqual([{ spaceId: '!a', count: 0 }])
  })
})
