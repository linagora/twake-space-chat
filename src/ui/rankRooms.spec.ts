import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'

import { forwardTargets, rankRooms, roomLabelWithSpace } from './rankRooms'

const entry = (
  name: string,
  lastActivityAt: number,
  unreadCount = 0
): RoomListEntry => ({
  room: aRoom({ id: `!${name}`, name }),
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

describe('roomLabelWithSpace (D729)', () => {
  const inSpace = (
    spaceName: string,
    channelName: string
  ): {
    space: RoomListEntry
    channel: RoomListEntry
    all: RoomListEntry[]
  } => {
    const space: RoomListEntry = {
      ...entry(spaceName, 1),
      room: aRoom({ id: '!space', name: spaceName, isSpace: true })
    }
    const channel: RoomListEntry = {
      ...entry(channelName, 2),
      room: aRoom({
        id: '!channel',
        name: channelName,
        parentSpaceIds: ['!space']
      })
    }
    return { space, channel, all: [space, channel] }
  }

  it('reads the name once when the channel is named like its space', () => {
    const { channel, all } = inSpace('Alpha', 'Alpha')

    expect(roomLabelWithSpace(channel, all)).toBe('Alpha')
  })

  it('keeps « channel (space) » when the names differ', () => {
    const { channel, all } = inSpace('Alpha', 'General')

    expect(roomLabelWithSpace(channel, all)).toBe('General (Alpha)')
  })

  it('still lists a channel named like its space when its name is typed', () => {
    const { channel, all } = inSpace('Alpha', 'Alpha')

    expect(forwardTargets(all, '!other', [], 'alpha')).toEqual([channel])
  })

  it('still lists a differently named channel when its space name is typed', () => {
    const { channel, all } = inSpace('Alpha', 'General')

    expect(forwardTargets(all, '!other', [], 'alpha')).toEqual([channel])
  })
})
