import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { aRoom } from '@/test/builders'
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
      // A room the list does not hold yet: its kind is not known
      { name: 'room_opened', roomId: '!a', input: 'pointer', kind: 'unknown' }
    ])
  })

  /*
   * Need of 2026-11-25 (Clément, docs/analytics-plan.md): « How many DMs,
   * rooms, threads does a visit open? » — `room_opened` per visit, by `kind`.
   */
  const kindOpened = async (
    room: Parameters<typeof aRoom>[0]
  ): Promise<unknown> => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a', ...room })]
    })
    const analytics = new InMemoryAnalytics()

    await makeOpenRoom({ ...chatPorts(chatRepository), analytics })(
      '!a',
      'pointer'
    )

    return (analytics.events[0] as { kind?: unknown } | undefined)?.kind
  }

  it('tells a direct room is opened', async () => {
    expect(await kindOpened({ kind: 'direct' })).toBe('direct')
  })

  it('tells a channel is opened', async () => {
    expect(await kindOpened({ kind: 'discussion' })).toBe('discussion')
  })

  it('tells a broadcast is opened', async () => {
    expect(await kindOpened({ kind: 'broadcast' })).toBe('broadcast')
  })

  it('tells a space is opened, whatever its kind of room', async () => {
    expect(await kindOpened({ kind: 'discussion', isSpace: true })).toBe(
      'space'
    )
  })

  it('still opens the room, of a kind unknown, when the list cannot be read', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a', kind: 'direct' })]
    })
    jest
      .spyOn(chatRepository, 'fetchRoomList')
      .mockRejectedValue(new Error('offline'))
    const analytics = new InMemoryAnalytics()

    await makeOpenRoom({ ...chatPorts(chatRepository), analytics })(
      '!a',
      'keyboard'
    )

    expect(chatRepository.openedRooms).toEqual(['!a'])
    expect(analytics.events).toEqual([
      { name: 'room_opened', roomId: '!a', input: 'keyboard', kind: 'unknown' }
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
