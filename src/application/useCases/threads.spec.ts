import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'

import {
  makeFetchThreadMessages,
  makeReplyInThread,
  makeTrackThreadOpened
} from './threads'

const makeMessage = (id: string, text: string): Message => ({
  id,
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text,
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

describe('threads', () => {
  it('reads the root then the replies of a thread', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.seedThread('$root', [
      makeMessage('$root', 'Release plan'),
      makeMessage('$r1', 'Looks good')
    ])

    const messages = await makeFetchThreadMessages({ chatRepository })(
      '!a',
      '$root'
    )

    expect(messages?.map(message => message.text)).toEqual([
      'Release plan',
      'Looks good'
    ])
  })

  it('replies in the thread with the trimmed text, and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    const result = await makeReplyInThread({ chatRepository, analytics })(
      '!a',
      '$root',
      '  shipping Friday  ',
      'keyboard'
    )

    expect(result).toEqual({ ok: true })
    expect(chatRepository.threadReplies).toEqual([
      {
        roomId: '!a',
        threadId: '$root',
        text: 'shipping Friday',
        mentions: [],
        command: null,
        isEmote: false
      }
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'thread_reply_sent',
      'thread_reply_succeeded'
    ])
  })

  it('refuses an empty reply', async () => {
    const chatRepository = new InMemoryChatRepository({})

    const result = await makeReplyInThread({
      chatRepository,
      analytics: new InMemoryAnalytics()
    })('!a', '$root', '   ', 'keyboard')

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(chatRepository.threadReplies).toEqual([])
  })

  it('tracks the opening of a thread', () => {
    const analytics = new InMemoryAnalytics()

    makeTrackThreadOpened({ analytics })('!a', 'pointer')

    expect(analytics.events).toEqual([
      { name: 'thread_opened', roomId: '!a', input: 'pointer' }
    ])
  })
})
