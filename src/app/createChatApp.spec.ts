import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { createChatApp } from './createChatApp'

describe('createChatApp', () => {
  it('wires the use cases to the repository and the analytics', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const app = createChatApp({
      ...chatPorts(chatRepository),
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      verification: encryption,
      analytics
    })

    await app.messages.sendMessage('!a', 'hello', { input: 'keyboard' })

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
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      verification: encryption,
      analytics: new InMemoryAnalytics()
    })

    await app.encryption.verifyDevice('k', 'keyboard')

    expect(await app.encryption.fetchDeviceSecurity()).toMatchObject({
      isDeviceVerified: true
    })
  })

  it('tells a subscriber about the changes, until it unsubscribes', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const app = createChatApp({
      ...chatPorts(chatRepository),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    const listener = jest.fn()

    const unsubscribe = app.subscribe(listener)
    await app.messages.sendMessage('!a', 'one', { input: 'pointer' })
    unsubscribe()
    await app.messages.sendMessage('!a', 'two', { input: 'pointer' })

    expect(listener).toHaveBeenCalledTimes(1)
  })
})
