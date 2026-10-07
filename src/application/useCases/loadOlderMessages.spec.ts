import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'

import { makeFetchChatView } from './fetchChatView'
import { makeLoadOlderMessages } from './loadOlderMessages'

const makeMessage = (id: string): Message => ({
  id,
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text: id,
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

describe('loadOlderMessages', () => {
  it('adds the older page above the messages, until there is no more', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [
        {
          roomId: '!a',
          name: 'A',
          avatarUrl: null,
          memberCount: 1,
          description: null,
          shareAlias: null,
          notificationLevel: 'all'
        }
      ],
      messages: { '!a': [makeMessage('$3')] },
      olderPages: { '!a': [[makeMessage('$1')], [makeMessage('$2')]] }
    })
    const analytics = new InMemoryAnalytics()
    const loadOlderMessages = makeLoadOlderMessages({
      chatRepository,
      analytics
    })
    const fetchChatView = makeFetchChatView({ chatRepository })

    const first = await fetchChatView('!a')
    const result = await loadOlderMessages('!a', 'pointer')
    const second = await fetchChatView('!a')
    await loadOlderMessages('!a', 'pointer')
    const last = await fetchChatView('!a')

    expect(first?.hasOlderMessages).toBe(true)
    expect(result).toEqual({ ok: true })
    expect(second?.messages.map(message => message.id)).toEqual(['$2', '$3'])
    expect(last?.messages.map(message => message.id)).toEqual([
      '$1',
      '$2',
      '$3'
    ])
    expect(last?.hasOlderMessages).toBe(false)
    expect(analytics.events.map(event => event.name)).toEqual([
      'older_messages_requested',
      'older_messages_loaded',
      'older_messages_requested',
      'older_messages_loaded'
    ])
  })
})
