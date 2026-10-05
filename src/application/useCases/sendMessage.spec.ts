import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'

import { makeSendMessage } from './sendMessage'

const setup = (): {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  sendMessage: ReturnType<typeof makeSendMessage>
} => {
  const chatRepository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  return {
    chatRepository,
    analytics,
    sendMessage: makeSendMessage({ chatRepository, analytics })
  }
}

describe('sendMessage', () => {
  it('sends the trimmed text and tracks the action and its success', async () => {
    const { chatRepository, analytics, sendMessage } = setup()

    const result = await sendMessage('!a', '  hello  ', 'keyboard')

    expect(result).toEqual({ ok: true })
    expect(chatRepository.sentMessages).toEqual([
      { roomId: '!a', text: 'hello' }
    ])
    expect(analytics.events).toEqual([
      { name: 'message_sent', roomId: '!a', input: 'keyboard' },
      { name: 'message_send_succeeded', roomId: '!a' }
    ])
  })

  it('refuses a blank message without calling the server', async () => {
    const { chatRepository, analytics, sendMessage } = setup()

    const result = await sendMessage('!a', '   ', 'pointer')

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(chatRepository.sentMessages).toEqual([])
    expect(analytics.events.at(-1)).toEqual({
      name: 'message_send_failed',
      roomId: '!a',
      errorCode: 'empty_message'
    })
  })

  it('reports a failure of the server and tracks its code', async () => {
    const { chatRepository, analytics, sendMessage } = setup()
    chatRepository.failSendingWith('request_failed')

    const result = await sendMessage('!a', 'hello', 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'message_send_failed',
      roomId: '!a',
      errorCode: 'request_failed'
    })
  })
})
