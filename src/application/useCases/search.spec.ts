import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeSearchAllMessages, makeSearchMessages } from './search'

const makeMessage = (id: string, text: string): Message =>
  aMessage({ id, text, sentAt: Number(id.slice(1)) })

const query = (text: string): SearchFilter => ({
  query: text,
  senderId: null,
  since: null,
  hasFile: false
})

describe('searchMessages', () => {
  const setup = (): {
    search: ReturnType<typeof makeSearchMessages>
    analytics: InMemoryAnalytics
    searchIndex: InMemorySearchIndex
  } => {
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$5', 'the quantum report')] },
      olderPages: { '!a': [[makeMessage('$1', 'quantum computing')]] }
    })
    const analytics = new InMemoryAnalytics()
    const searchIndex = new InMemorySearchIndex()
    return {
      search: makeSearchMessages({
        ...chatPorts(chatRepository),
        analytics,
        searchIndex
      }),
      analytics,
      searchIndex
    }
  }

  it('finds what this device read before, and what it holds now, newest first', async () => {
    const { search, searchIndex } = setup()
    // Read in an earlier session, out of the timeline held now
    await searchIndex.saveEntries([
      {
        roomId: '!a',
        messageId: '$4',
        senderId: '@a:t',
        senderName: 'A',
        text: 'Quantum leap',
        sentAt: 4,
        hasFile: false
      }
    ])

    const result = await search('!a', query('QUANTUM'), 'keyboard')

    expect(result).toMatchObject({ ok: true, isComplete: false })
    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$5', '$4'])
  })

  it('skips the local echoes already sealed in the index', async () => {
    const { search, searchIndex } = setup()
    await searchIndex.saveEntries([
      {
        roomId: '!a',
        messageId: '~!a:t:txn1',
        senderId: '@a:t',
        senderName: 'A',
        text: 'quantum echo',
        sentAt: 6,
        hasFile: false
      }
    ])

    const result = await search('!a', query('quantum'), 'keyboard')

    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$5'])
  })

  it('never tracks what the user looks for, only which filters', async () => {
    const { search, analytics } = setup()

    await search('!a', query('quantum'), 'keyboard')

    expect(JSON.stringify(analytics.events)).not.toContain('quantum')
    expect(analytics.events[0]).toMatchObject({
      hasAuthorFilter: false,
      hasFileFilter: false
    })
  })

  it('refuses a search that asks for nothing', async () => {
    const { search } = setup()

    expect(await search('!a', query('  '), 'keyboard')).toEqual({
      ok: false,
      error: 'empty_query'
    })
  })
})

describe('searchAllMessages', () => {
  it('finds the messages of every room, newest first, and nothing for no words', async () => {
    const searchIndex = new InMemorySearchIndex()
    const entry = (
      roomId: string,
      messageId: string,
      text: string
    ): IndexedMessage => ({
      roomId,
      messageId,
      senderId: '@a:t',
      senderName: 'A',
      text,
      sentAt: Number(messageId.slice(1)),
      hasFile: false
    })
    await searchIndex.saveEntries([
      entry('!a', '$1', 'quantum report'),
      entry('!b', '$2', 'the Quantum plan'),
      entry('!b', '$3', 'lunch')
    ])
    // Held now, never indexed: the first sync does not feed the index
    const chatRepository = new InMemoryChatRepository({
      messages: { '!c': [makeMessage('$9', 'quantum leap')] }
    })
    const search = makeSearchAllMessages({
      ...chatPorts(chatRepository),
      searchIndex
    })

    const found = await search('quantum', ['!c'])
    expect(found.map(message => message.messageId)).toEqual(['$9', '$2', '$1'])
    expect(await search('  ', ['!c'])).toEqual([])
  })
})
