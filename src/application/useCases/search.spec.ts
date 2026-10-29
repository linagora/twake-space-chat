import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeSearchAllMessages,
  makeSearchMessages,
  makeSearchOlderMessages,
  SEARCH_OLDER_PAGE_CAP
} from './search'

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

describe('searchOlderMessages', () => {
  const setup = (
    olderPages: Message[][]
  ): {
    analytics: InMemoryAnalytics
    search: ReturnType<typeof makeSearchOlderMessages>
  } => {
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$900', 'recent')] },
      // The last page is the nearest one
      olderPages: { '!a': olderPages }
    })
    const analytics = new InMemoryAnalytics()
    return {
      analytics,
      search: makeSearchOlderMessages({
        ...chatPorts(chatRepository),
        analytics,
        searchIndex: new InMemorySearchIndex()
      })
    }
  }

  it('pages back until a match shows, and stops there', async () => {
    const { search, analytics } = setup([
      [makeMessage('$1', 'lunch')],
      [makeMessage('$2', 'the owner')],
      [makeMessage('$3', 'coffee')]
    ])

    const result = await search(
      '!a',
      query('owner'),
      new AbortController().signal
    )

    expect(result).toMatchObject({ ok: true, stop: 'found', isComplete: false })
    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$2'])
    expect(analytics.events.at(-1)).toMatchObject({
      name: 'room_search_older_ended',
      pages: 2
    })
  })

  it('stops at the start of the room when nothing matches', async () => {
    const { search } = setup([[makeMessage('$1', 'lunch')]])

    expect(
      await search('!a', query('owner'), new AbortController().signal)
    ).toMatchObject({ ok: true, stop: 'start', isComplete: true, messages: [] })
  })

  it('leaves out the messages of ignored people and stops at the Delete chat boundary', async () => {
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$900', 'recent')] },
      olderPages: {
        '!a': [
          [makeMessage('$1', 'owner before the deletion')],
          [makeMessage('$500', 'owner after the deletion')],
          [makeMessage('$600', 'lunch')]
        ]
      }
    })
    chatRepository.deletedChats = { '!a': { before_ts: 100 } }
    chatRepository.ignoredUsers = ['@ignored:t']
    const searchIndex = new InMemorySearchIndex()
    await searchIndex.saveEntries([
      {
        roomId: '!a',
        messageId: '$700',
        senderId: '@ignored:t',
        senderName: 'I',
        text: 'owner from an ignored person',
        sentAt: 700,
        hasFile: false
      }
    ])
    const search = makeSearchOlderMessages({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics(),
      searchIndex
    })

    const result = await search(
      '!a',
      query('owner'),
      new AbortController().signal
    )

    // $500 is found one page in; the page of $1 is never needed
    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$500'])
    const rest = await search(
      '!a',
      query('before'),
      new AbortController().signal
    )
    // Reading on reaches $1, hidden: the history counts as read to its start
    expect(rest).toMatchObject({ ok: true, stop: 'start', messages: [] })
  })

  it('stops at the cap, and when the user stops it', async () => {
    const pages = Array.from({ length: SEARCH_OLDER_PAGE_CAP + 5 }, (_, i) => [
      makeMessage(`$${String(i + 1)}`, 'lunch')
    ])
    const { search } = setup(pages)

    expect(
      await search('!a', query('owner'), new AbortController().signal)
    ).toMatchObject({ ok: true, stop: 'cap' })

    const stopped = new AbortController()
    stopped.abort()
    expect(await search('!a', query('owner'), stopped.signal)).toMatchObject({
      ok: true,
      stop: 'stopped'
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
