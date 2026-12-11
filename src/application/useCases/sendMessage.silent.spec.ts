import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeSendMessage } from './sendMessage'

const setup = (): {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  sendMessage: ReturnType<typeof makeSendMessage>
} => {
  const chatRepository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  return {
    ...chatPorts(chatRepository),
    analytics,
    sendMessage: makeSendMessage({ ...chatPorts(chatRepository), analytics })
  }
}

// Issue #1185: « Send without sound ». The words of the message are never
// touched; the mark travels to the sender, which writes it in the content.
describe('sendMessage without sound', () => {
  it('passes the silent choice to the sender with the text as typed', async () => {
    const { chatRepository, sendMessage } = setup()

    const result = await sendMessage('!a', '  late news  ', {
      input: 'pointer',
      isSilent: true
    })

    expect(result).toEqual({ ok: true, eventId: '$sent1' })
    expect(chatRepository.sentMessages).toEqual([
      expect.objectContaining({
        roomId: '!a',
        text: 'late news',
        isSilent: true
      })
    ])
  })

  it('does not mark a normal message', async () => {
    const { chatRepository, sendMessage } = setup()

    await sendMessage('!a', 'hello', { input: 'keyboard' })

    expect(chatRepository.sentMessages[0]).not.toHaveProperty('isSilent', true)
  })

  it('tracks that the message was sent without sound', async () => {
    const { analytics, sendMessage } = setup()

    await sendMessage('!a', 'hello', { input: 'pointer', isSilent: true })

    expect(analytics.events[0]).toMatchObject({
      name: 'message_sent',
      roomId: '!a',
      isSilent: true
    })
  })

  it('does not track a normal message as silent', async () => {
    const { analytics, sendMessage } = setup()

    await sendMessage('!a', 'hello', { input: 'keyboard' })

    expect(analytics.events[0]).toMatchObject({ name: 'message_sent' })
    expect(analytics.events[0]).not.toHaveProperty('isSilent', true)
  })
})
