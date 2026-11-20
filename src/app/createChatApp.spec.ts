import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aMessage, aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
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

  // Clément, 2026-11-20: « Move to thread » of the menu of a message
  it('moves a reply of the user into the thread of the message it quotes', async () => {
    const chatRepository = new InMemoryChatRepository({
      messages: {
        '!a': [
          aMessage({ id: '$q', text: 'where do we eat?' }),
          aMessage({
            id: '$m',
            text: 'at noon',
            isOwn: true,
            replyTo: { messageId: '$q', senderName: 'A', text: 'where?' }
          })
        ]
      }
    })
    const app = createChatApp({
      ...chatPorts(chatRepository),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })

    expect(await app.messages.moveToThread('!a', '$m', 'pointer')).toEqual({
      ok: true,
      threadId: '$q'
    })
    expect(
      (await app.threads.fetchThreadMessages('!a', '$q'))?.map(m => m.text)
    ).toContain('at noon')
  })
})

describe('createChatApp and the call frame', () => {
  const setup = (
    meetUrl: string | null = 'https://meet.test'
  ): {
    app: ReturnType<typeof createChatApp>
    frame: FakeCallFrame
    calls: InMemoryCalls
  } => {
    const frame = new FakeCallFrame()
    const calls = new InMemoryCalls()
    const repository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!team', name: '!team', kind: 'discussion' })]
    })
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const app = createChatApp({
      ...chatPorts(repository),
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      verification: encryption,
      analytics: new InMemoryAnalytics(),
      calls,
      callMedia: new InMemoryCallMedia(),
      callFrame: frame,
      meetUrl
    })
    return { app, frame, calls }
  }

  it('gives the host of the frame the frame it was given', () => {
    const { app, frame } = setup()

    expect(app.callFrame).toBe(frame)
  })

  it('draws the call asked in a frame in that same frame: the host and the controls share it', async () => {
    const { app, frame } = setup()

    const pending = app.calls.callControls?.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer',
      undefined,
      true
    )
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })

    expect(frame.opened).toHaveLength(1)
    expect(frame.opened[0]?.options).toMatchObject({
      roomId: '!team',
      meetUrl: 'https://meet.test'
    })
    frame.joined()
    expect(await pending).toEqual({ ok: true })
  })

  it('keeps the native call without a frame', async () => {
    const { app } = setup()

    expect(
      await app.calls.callControls?.join(
        '!team',
        DEFAULT_CALL_CHOICE,
        false,
        'pointer'
      )
    ).toEqual({ ok: true })
  })

  it('keeps the native call when the well-known names no Meet, even asked in a frame', async () => {
    const { app, frame } = setup(null)

    const result = await app.calls.callControls?.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer',
      undefined,
      true
    )

    expect(result).toEqual({ ok: true })
    expect(frame.opened).toEqual([])
  })
})
