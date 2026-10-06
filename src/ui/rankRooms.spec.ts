import { type RoomListEntry } from '@/application/useCases/fetchRoomList'

import { rankRooms } from './rankRooms'

const entry = (
  name: string,
  lastActivityAt: number,
  unreadCount = 0
): RoomListEntry => ({
  room: {
    id: `!${name}`,
    name,
    kind: 'discussion',
    isSpace: false,
    postPowerLevel: 0,
    parentSpaceIds: []
  },
  unread: { unreadCount, mentionCount: 0 },
  lastMessage: null,
  notificationLevel: 'all',
  lastActivityAt
})

describe('rankRooms', () => {
  it('offers the unread rooms first, then the most recent, matching the letters typed', () => {
    const rooms = [
      entry('Équipe design', 30),
      entry('Equipe produit', 10, 2),
      entry('Marketing', 50)
    ]

    expect(rankRooms(rooms, 'equipe').map(room => room.room.name)).toEqual([
      'Equipe produit',
      'Équipe design'
    ])
    expect(rankRooms(rooms, '').map(room => room.room.name)).toEqual([
      'Equipe produit',
      'Marketing',
      'Équipe design'
    ])
  })
})
