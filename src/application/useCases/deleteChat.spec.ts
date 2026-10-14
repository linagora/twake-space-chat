import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeDeleteChat } from './roomActions'

describe('deleteChat', () => {
  it('hides the history up to now, without leaving the room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a' })]
    })
    const analytics = new InMemoryAnalytics()

    const result = await makeDeleteChat({
      ...chatPorts(chatRepository),
      analytics,
      now: () => 500
    })('!a', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(await chatRepository.fetchDeletedChats()).toEqual({
      '!a': { before_ts: 500 }
    })
    expect(analytics.events).toEqual([
      { name: 'chat_deleted', roomId: '!a', input: 'pointer' }
    ])
  })
})
