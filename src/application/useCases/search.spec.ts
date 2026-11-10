import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryServerSearch } from '@/test/fakes/InMemoryServerSearch'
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

// Issue #881: a room in the clear is searched on the server too, as the
// Flutter client does; an encrypted one never leaves the device (D21)
describe('searchMessages, with the search of the server', () => {
  /** A message the server finds in `!a`, sent at its number. */
  const onServer = (
    messageId: string,
    text: string,
    overrides: Partial<IndexedMessage> = {}
  ): IndexedMessage => ({
    roomId: '!a',
    messageId,
    senderId: '@b:t',
    senderName: 'B',
    text,
    sentAt: Number(messageId.slice(1)),
    hasFile: false,
    ...overrides
  })

  const setup = ({
    isEncrypted = false,
    isListed = true,
    hasServerSearch = true
  }: {
    isEncrypted?: boolean
    /** The room is in the room list: its encryption is known. */
    isListed?: boolean
    hasServerSearch?: boolean
  } = {}): {
    search: ReturnType<typeof makeSearchMessages>
    server: InMemoryServerSearch
    chatRepository: InMemoryChatRepository
  } => {
    const chatRepository = new InMemoryChatRepository({
      rooms: isListed ? [aRoom({ id: '!a', isEncrypted })] : [],
      // Only this message is held: the older ones were never read here
      messages: { '!a': [makeMessage('$5', 'the owner of the room')] },
      olderPages: { '!a': [[makeMessage('$1', 'lunch')]] }
    })
    const server = new InMemoryServerSearch()
    return {
      search: makeSearchMessages({
        ...chatPorts(chatRepository),
        ...(hasServerSearch && { serverSearch: server }),
        analytics: new InMemoryAnalytics(),
        searchIndex: new InMemorySearchIndex()
      }),
      server,
      chatRepository
    }
  }

  const idsOf = (
    result: Awaited<ReturnType<ReturnType<typeof makeSearchMessages>>>
  ): readonly string[] | false =>
    result.ok && result.messages.map(message => message.messageId)

  it('in a room in the clear, adds what the server finds, each message once, newest first', async () => {
    const { search, server } = setup()
    server.entries.push(
      onServer('$7', 'owner again'),
      // Also held on the device: shown once
      onServer('$5', 'the owner of the room', { senderId: '@a:t' }),
      onServer('$3', 'an owner, long ago')
    )

    const result = await search('!a', query('owner'), 'keyboard')

    expect(idsOf(result)).toEqual(['$7', '$5', '$3'])
  })

  it('in an encrypted room, never asks the server and finds what the device read', async () => {
    const { search, server } = setup({ isEncrypted: true })
    server.entries.push(onServer('$7', 'owner again'))

    const result = await search('!a', query('owner'), 'keyboard')

    expect(server.calls).toEqual([])
    expect(idsOf(result)).toEqual(['$5'])
  })

  it('leaves out what the server finds from ignored people and before Delete chat', async () => {
    const { search, server, chatRepository } = setup()
    chatRepository.deletedChats = { '!a': { before_ts: 4 } }
    chatRepository.ignoredUsers = ['@ignored:t']
    server.entries.push(
      onServer('$7', 'owner from an ignored person', {
        senderId: '@ignored:t'
      }),
      onServer('$6', 'owner after the deletion'),
      onServer('$3', 'owner before the deletion')
    )

    const result = await search('!a', query('owner'), 'keyboard')

    expect(idsOf(result)).toEqual(['$6', '$5'])
  })

  it('keeps the author asked for on what the server finds', async () => {
    const { search, server } = setup()
    server.entries.push(
      onServer('$7', 'owner from someone else'),
      onServer('$6', 'owner from A', { senderId: '@a:t' })
    )

    const result = await search(
      '!a',
      { ...query('owner'), senderId: '@a:t' },
      'keyboard'
    )

    expect(idsOf(result)).toEqual(['$6', '$5'])
  })

  it('never asks the server for a search without words, an author alone', async () => {
    const { search, server } = setup()
    server.entries.push(onServer('$7', 'anything from A', { senderId: '@a:t' }))

    const result = await search(
      '!a',
      { ...query('  '), senderId: '@a:t' },
      'keyboard'
    )

    expect(server.calls).toEqual([])
    expect(idsOf(result)).toEqual(['$5'])
  })

  it('never asks the server about a room whose encryption is not known yet', async () => {
    const { search, server } = setup({ isListed: false })
    server.entries.push(onServer('$7', 'owner again'))

    const result = await search('!a', query('owner'), 'keyboard')

    expect(server.calls).toEqual([])
    expect(idsOf(result)).toEqual(['$5'])
  })

  it('without the search of the server, finds what the device read', async () => {
    const { search } = setup({ hasServerSearch: false })

    const result = await search('!a', query('owner'), 'keyboard')

    expect(idsOf(result)).toEqual(['$5'])
  })

  it('when the server fails, still gives what the device found', async () => {
    const { search, server } = setup()
    server.entries.push(onServer('$7', 'owner again'))
    server.error = new Error('M_UNKNOWN')

    const result = await search('!a', query('owner'), 'keyboard')

    expect(result).toMatchObject({ ok: true })
    expect(idsOf(result)).toEqual(['$5'])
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
      searchIndex,
      analytics: new InMemoryAnalytics()
    })

    const found = await search('quantum', ['!c'])
    expect(found.map(message => message.messageId)).toEqual(['$9', '$2', '$1'])
    expect(await search('  ', ['!c'])).toEqual([])
  })
})

// Need of 2026-11-09 (« every action tracked »): a search of every room is an
// event with how much it found, never what was searched, not even its length
describe('searchAllMessages tracking', () => {
  const setup = (): {
    search: ReturnType<typeof makeSearchAllMessages>
    analytics: InMemoryAnalytics
  } => {
    const chatRepository = new InMemoryChatRepository({
      messages: {
        '!c': [
          makeMessage('$8', 'quantum leap'),
          makeMessage('$9', 'quantum jump')
        ]
      }
    })
    const analytics = new InMemoryAnalytics()
    const search = makeSearchAllMessages({
      ...chatPorts(chatRepository),
      searchIndex: new InMemorySearchIndex(),
      analytics
    })
    return { search, analytics }
  }

  it('tracks one search with the number of messages found', async () => {
    const { search, analytics } = setup()

    await search('quantum', ['!c'])

    expect(analytics.events).toEqual([
      { name: 'messages_searched', resultCount: 2 }
    ])
  })

  it('tracks a search that found nothing as zero', async () => {
    const { search, analytics } = setup()

    await search('zebra', ['!c'])

    expect(analytics.events).toEqual([
      { name: 'messages_searched', resultCount: 0 }
    ])
  })

  it('never sends the words searched, nor how long they are', async () => {
    const { search, analytics } = setup()

    await search('quantum', ['!c'])

    expect(analytics.events).toHaveLength(1)
    const sent = JSON.stringify(analytics.events)
    expect(sent).not.toContain('quantum')
    expect(sent).not.toMatch(/length|query|term/i)
  })

  it('tracks nothing for an empty or blank search', async () => {
    const { search, analytics } = setup()

    await search('', ['!c'])
    await search('   ', ['!c'])

    expect(analytics.events).toEqual([])
  })
})
