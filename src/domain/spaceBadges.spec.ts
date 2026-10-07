import { type UnreadCount } from './readState'
import { type Room } from './room'
import { computeSpaceBadges, roomBadgeCount } from './spaceBadges'

const entry = (
  id: string,
  unread: Partial<UnreadCount>,
  options: Partial<Pick<Room, 'isSpace' | 'kind' | 'parentSpaceIds'>> = {}
): { room: Room; unread: UnreadCount } => ({
  room: {
    id,
    name: id,
    kind: 'discussion',
    isSpace: false,
    postPowerLevel: 0,
    parentSpaceIds: [],
    ...options
  },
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
  it('adds up the space itself and its rooms, one badge per space', () => {
    expect(
      computeSpaceBadges([
        space('!design', { unreadCount: 1 }),
        entry('!logo', { unreadCount: 3 }, { parentSpaceIds: ['!design'] }),
        entry('!muted', { mentionCount: 1 }, { parentSpaceIds: ['!design'] }),
        space('!ops')
      ])
    ).toEqual([
      { spaceId: '!design', count: 5 },
      { spaceId: '!ops', count: 0 }
    ])
  })

  it('counts a sub-space and its rooms in every space above it', () => {
    expect(
      computeSpaceBadges([
        space('!top'),
        space('!sub', { unreadCount: 1 }, ['!top']),
        entry('!room', { unreadCount: 2 }, { parentSpaceIds: ['!sub'] })
      ])
    ).toEqual([
      { spaceId: '!top', count: 3 },
      { spaceId: '!sub', count: 3 }
    ])
  })

  it('counts a room in each of its spaces', () => {
    expect(
      computeSpaceBadges([
        space('!a'),
        space('!b'),
        entry('!shared', { unreadCount: 2 }, { parentSpaceIds: ['!a', '!b'] })
      ])
    ).toEqual([
      { spaceId: '!a', count: 2 },
      { spaceId: '!b', count: 2 }
    ])
  })

  it('leaves out direct rooms and spaces the user is not in', () => {
    expect(
      computeSpaceBadges([
        space('!a'),
        entry('!dm', { unreadCount: 5 }, { kind: 'direct' }),
        entry('!elsewhere', { unreadCount: 1 }, { parentSpaceIds: ['!gone'] })
      ])
    ).toEqual([{ spaceId: '!a', count: 0 }])
  })

  it('counts each room once when spaces hold each other', () => {
    expect(
      computeSpaceBadges([
        space('!a', {}, ['!b']),
        space('!b', {}, ['!a']),
        entry('!room', { unreadCount: 1 }, { parentSpaceIds: ['!a'] })
      ])
    ).toEqual([
      { spaceId: '!a', count: 1 },
      { spaceId: '!b', count: 1 }
    ])
  })
})
