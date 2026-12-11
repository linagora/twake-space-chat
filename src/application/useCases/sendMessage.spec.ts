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

describe('sendMessage', () => {
  it('sends the trimmed text and tracks the action and its success', async () => {
    const { chatRepository, analytics, sendMessage } = setup()

    const result = await sendMessage('!a', '  hello  ', { input: 'keyboard' })

    expect(result).toEqual({ ok: true, eventId: '$sent1' })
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
    expect(analytics.events).toEqual([
      {
        name: 'message_sent',
        roomId: '!a',
        input: 'keyboard',
        isReply: false,
        mentionCount: 0,
        isBotCommand: false
      },
      { name: 'message_send_succeeded', roomId: '!a' }
    ])
  })

  it('sends a reply with the message it answers', async () => {
    const { chatRepository, analytics, sendMessage } = setup()

    await sendMessage('!a', 'yes', {
      input: 'keyboard',
      replyToId: '$question'
    })

    expect(chatRepository.sentMessages).toEqual([
      {
        roomId: '!a',
        text: 'yes',
        replyToId: '$question',
        mentions: [],
        command: null,
        isEmote: false
      }
    ])
    expect(analytics.events[0]).toMatchObject({ isReply: true })
  })

  it('notifies only the people the text still names', async () => {
    const { chatRepository, analytics, sendMessage } = setup()
    const pierre = { userId: '@pierre:t', name: 'Pierre' }
    const zoe = { userId: '@zoe:t', name: 'Zoé' }

    await sendMessage('!a', 'Pierre, look', {
      input: 'keyboard',
      mentions: [pierre, zoe]
    })

    expect(chatRepository.sentMessages[0]?.mentions).toEqual([pierre])
    expect(analytics.events[0]).toMatchObject({ mentionCount: 1 })
  })

  it('sends /me as an action, and refuses an unknown command', async () => {
    const { chatRepository, sendMessage } = setup()

    await sendMessage('!a', '/me waves', { input: 'keyboard' })
    const unknown = await sendMessage('!a', '/foo', { input: 'keyboard' })

    expect(chatRepository.sentMessages).toMatchObject([
      { text: 'waves', isEmote: true }
    ])
    expect(unknown).toEqual({ ok: false, error: 'unknown_command' })
  })

  it('refuses a blank message without calling the server', async () => {
    const { chatRepository, analytics, sendMessage } = setup()

    const result = await sendMessage('!a', '   ', { input: 'pointer' })

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(chatRepository.sentMessages).toEqual([])
    expect(analytics.events.at(-1)).toEqual({
      name: 'message_send_failed',
      roomId: '!a',
      errorCode: 'empty_message'
    })
  })

  it('reports a failure of the server, the message kept to send again, and tracks its code', async () => {
    const { chatRepository, analytics, sendMessage } = setup()
    chatRepository.failSendingWith('request_failed', '~unsent')

    const result = await sendMessage('!a', 'hello', { input: 'pointer' })

    expect(result).toEqual({
      ok: false,
      error: 'request_failed',
      unsentId: '~unsent'
    })
    expect(analytics.events.at(-1)).toEqual({
      name: 'message_send_failed',
      roomId: '!a',
      errorCode: 'request_failed'
    })
  })
})
