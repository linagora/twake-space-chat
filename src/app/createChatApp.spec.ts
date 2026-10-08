import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { InMemoryEncryption } from '@/adapters/memory/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/adapters/memory/InMemoryRoomManagement'

import { createChatApp } from './createChatApp'

describe('createChatApp', () => {
  it('wires the use cases to the repository and the analytics', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const app = createChatApp({
      chatRepository,
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      analytics
    })

    await app.sendMessage('!a', 'hello', { input: 'keyboard' })

    expect(chatRepository.sentMessages).toEqual([
      {
        roomId: '!a',
        text: 'hello',
        replyToId: null,
        mentions: [],
        command: null,
        isEmote: false
      }
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'message_sent',
      'message_send_succeeded'
    ])
  })

  it('verifies the device through the encryption port', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const app = createChatApp({
      chatRepository: new InMemoryChatRepository({}),
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      analytics: new InMemoryAnalytics()
    })

    await app.verifyDevice('k', 'keyboard')

    expect(await app.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: true
    })
  })

  it('tells a subscriber about the changes, until it unsubscribes', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const app = createChatApp({
      chatRepository,
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    const listener = jest.fn()

    const unsubscribe = app.subscribe(listener)
    await app.sendMessage('!a', 'one', { input: 'pointer' })
    unsubscribe()
    await app.sendMessage('!a', 'two', { input: 'pointer' })

    expect(listener).toHaveBeenCalledTimes(1)
  })
})
