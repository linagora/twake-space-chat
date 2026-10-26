import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeDeleteChat, makeUndeleteChat } from './roomActions'

describe('deleteChat', () => {
  it('hides the history up to now, without leaving the room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a' })]
    })
    const analytics = new InMemoryAnalytics()
    const markRoomAsRead = jest.fn(() => Promise.resolve({ ok: true as const }))

    const result = await makeDeleteChat({
      ...chatPorts(chatRepository),
      analytics,
      markRoomAsRead,
      now: () => 500
    })('!a', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(await chatRepository.fetchDeletedChats()).toEqual({
      '!a': { before_ts: 500 }
    })
    expect(markRoomAsRead).toHaveBeenCalledWith('!a', 'pointer')
    expect(analytics.events).toEqual([
      { name: 'chat_deleted', roomId: '!a', input: 'pointer' }
    ])
  })

  it('undoes the deletion: the entry goes, the event is recorded', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a' })]
    })
    chatRepository.deletedChats = {
      '!a': { before_ts: 500 },
      '!b': { before_ts: 1 }
    }
    const analytics = new InMemoryAnalytics()

    const result = await makeUndeleteChat({
      ...chatPorts(chatRepository),
      analytics
    })('!a', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(await chatRepository.fetchDeletedChats()).toEqual({
      '!b': { before_ts: 1 }
    })
    expect(analytics.events).toEqual([
      { name: 'chat_delete_undone', roomId: '!a', input: 'pointer' }
    ])
  })
})
