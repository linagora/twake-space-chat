import { type RoomReadState } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchSpaceRoomSummaries } from './fetchSpaceRoomSummaries'

const SPACE_ID = '!space:twake.app'

const makeRoom = (id: string, parentSpaceIds: string[] = [SPACE_ID]): Room =>
  aRoom({ id, name: id, parentSpaceIds })

const makeReadState = (
  roomId: string,
  unreadCount: number,
  threadUnreadCount = 0
): RoomReadState => ({
  roomId,
  main: { unreadCount, mentionCount: 0, latestEventId: '$main' },
  threads: [
    {
      threadId: '$root',
      unreadCount: threadUnreadCount,
      mentionCount: 0,
      latestEventId: '$reply',
      isParticipating: true
    }
  ]
})

describe('fetchSpaceRoomSummaries', () => {
  it('lists the rooms of the space only', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a'), makeRoom('!b', ['!other']), makeRoom('!c', [])]
    })
    const fetchSpaceRoomSummaries = makeFetchSpaceRoomSummaries({
      ...chatPorts(chatRepository)
    })

    const { rooms } = await fetchSpaceRoomSummaries(SPACE_ID)

    expect(rooms.map(summary => summary.room.id)).toEqual(['!a'])
  })

  it('counts a reply in a followed thread in the room and in the space', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a'), makeRoom('!b')],
      readStates: [makeReadState('!a', 0, 1), makeReadState('!b', 2)]
    })
    const fetchSpaceRoomSummaries = makeFetchSpaceRoomSummaries({
      ...chatPorts(chatRepository)
    })

    const summaries = await fetchSpaceRoomSummaries(SPACE_ID)

    expect(summaries.rooms.map(summary => summary.unread.unreadCount)).toEqual([
      1, 2
    ])
    expect(summaries.unread).toEqual({ unreadCount: 3, mentionCount: 0 })
  })

  it('shows nothing unread for a room without read state', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    const fetchSpaceRoomSummaries = makeFetchSpaceRoomSummaries({
      ...chatPorts(chatRepository)
    })

    const summaries = await fetchSpaceRoomSummaries(SPACE_ID)

    expect(summaries.unread).toEqual({ unreadCount: 0, mentionCount: 0 })
  })
})
