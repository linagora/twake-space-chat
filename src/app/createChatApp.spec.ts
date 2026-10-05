import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'

import { createChatApp } from './createChatApp'

describe('createChatApp', () => {
  it('wires the use cases to the repository and the analytics', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const app = createChatApp({ chatRepository, analytics })

    await app.sendMessage('!a', 'hello', 'keyboard')

    expect(chatRepository.sentMessages).toEqual([
      { roomId: '!a', text: 'hello' }
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'message_sent',
      'message_send_succeeded'
    ])
  })

  it('tells a subscriber about the changes, until it unsubscribes', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const app = createChatApp({
      chatRepository,
      analytics: new InMemoryAnalytics()
    })
    const listener = jest.fn()

    const unsubscribe = app.subscribe(listener)
    await app.sendMessage('!a', 'one', 'pointer')
    unsubscribe()
    await app.sendMessage('!a', 'two', 'pointer')

    expect(listener).toHaveBeenCalledTimes(1)
  })
})
