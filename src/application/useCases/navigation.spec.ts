import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeLoadMoreRooms,
  makeOpenRoom,
  makeSearchAllRooms
} from './navigation'

describe('openRoom', () => {
  it('syncs the room in full and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    await makeOpenRoom({ ...chatPorts(chatRepository), analytics })(
      '!a',
      'pointer'
    )

    expect(chatRepository.openedRooms).toEqual(['!a'])
    expect(analytics.events).toEqual([
      { name: 'room_opened', roomId: '!a', input: 'pointer' }
    ])
  })
})

describe('searchAllRooms', () => {
  it('asks to sync the rooms the search names, past the window', async () => {
    const chatRepository = new InMemoryChatRepository({})

    await makeSearchAllRooms({ chatRepository })('lan chi')

    expect(chatRepository.roomSearches).toEqual(['lan chi'])
  })
})

describe('loadMoreRooms', () => {
  it('says when every room is already listed', async () => {
    const analytics = new InMemoryAnalytics()

    const more = await makeLoadMoreRooms({
      ...chatPorts(new InMemoryChatRepository({})),
      analytics
    })()

    expect(more).toBe(false)
    expect(analytics.events.map(event => event.name)).toEqual([
      'more_rooms_requested'
    ])
  })
})
