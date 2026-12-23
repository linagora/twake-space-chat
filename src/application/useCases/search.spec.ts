import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'
import { aMessage, aRoom, aThread } from '@/test/builders'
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

describe('searchMessages, with the search of the server', () => {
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
    isListed?: boolean
    hasServerSearch?: boolean
  } = {}): {
    search: ReturnType<typeof makeSearchMessages>
    server: InMemoryServerSearch
    chatRepository: InMemoryChatRepository
  } => {
    const chatRepository = new InMemoryChatRepository({
      rooms: isListed ? [aRoom({ id: '!a', isEncrypted })] : [],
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
  it('says the server searched a room in the clear, even when it found nothing', async () => {
    const { search } = setup()

    const result = await search('!a', query('owner'), 'keyboard')

    expect(result).toMatchObject({ ok: true, isServerAsked: true })
  })

  it.each([
    ['an encrypted room', { isEncrypted: true }],
    ['a room whose encryption is not known yet', { isListed: false }],
    ['a deployment without a server search', { hasServerSearch: false }]
  ])('says the server did not search %s', async (_, options) => {
    const { search } = setup(options)

    const result = await search('!a', query('owner'), 'keyboard')

    expect(result).toMatchObject({ ok: true, isServerAsked: false })
  })

  it('says the server did not search when it failed', async () => {
    const { search, server } = setup()
    server.error = new Error('M_UNKNOWN')

    const result = await search('!a', query('owner'), 'keyboard')

    expect(result).toMatchObject({ ok: true, isServerAsked: false })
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

    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$500'])
    const rest = await search(
      '!a',
      query('before'),
      new AbortController().signal
    )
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
    const chatRepository = new InMemoryChatRepository({
      messages: { '!c': [makeMessage('$9', 'quantum leap')] }
    })
    const search = makeSearchAllMessages({
      ...chatPorts(chatRepository),
      searchIndex,
      analytics: new InMemoryAnalytics()
    })

    const found = await search('quantum', ['!a', '!b', '!c'])
    expect(found.messages.map(message => message.messageId)).toEqual([
      '$9',
      '$2',
      '$1'
    ])
    expect(await search('  ', ['!c'])).toMatchObject({
      messages: [],
      next: null
    })
  })
})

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

const serverEntry = (
  messageId: string,
  overrides: Partial<IndexedMessage> = {}
): IndexedMessage => ({
  roomId: '!a',
  messageId,
  senderId: '@b:t',
  senderName: 'B',
  text: 'owner',
  sentAt: Number(messageId.slice(1)),
  hasFile: false,
  ...overrides
})

const serverEntries = (
  from: number,
  to: number,
  overrides: Partial<IndexedMessage> = {}
): IndexedMessage[] =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    serverEntry(`$${String(from + index)}`, overrides)
  )

describe('searchMessages, page after page of the server', () => {
  const setup = ({
    isEncrypted = false,
    hasServerSearch = true
  }: { isEncrypted?: boolean; hasServerSearch?: boolean } = {}): {
    search: ReturnType<typeof makeSearchMessages>
    server: InMemoryServerSearch
    chatRepository: InMemoryChatRepository
  } => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a', isEncrypted })],
      messages: { '!a': [makeMessage('$500', 'the owner, held here')] }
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

  const nextOf = async (
    search: ReturnType<typeof makeSearchMessages>,
    filter: SearchFilter = query('owner')
  ): Promise<string> => {
    const first = await search('!a', filter, 'keyboard')
    if (!first.ok || first.next === null) throw new Error('no next page')
    return first.next
  }

  it('says there is a next page, and gives that page alone when asked', async () => {
    const { search, server } = setup()
    server.entries.push(...serverEntries(1, 60))

    const next = await nextOf(search)
    const second = await search('!a', query('owner'), 'keyboard', next)

    expect(second).toMatchObject({ ok: true, next: null })
    expect(
      second.ok && second.messages.map(message => message.messageId)
    ).toEqual(
      serverEntries(1, 10)
        .map(entry => entry.messageId)
        .reverse()
    )
  })

  it('keeps the author, date, file, ignored people and Delete chat on the next page', async () => {
    const { search, server, chatRepository } = setup()
    chatRepository.deletedChats = { '!a': { before_ts: 3 } }
    chatRepository.ignoredUsers = ['@ignored:t']
    const wanted = { senderId: '@a:t', hasFile: true }
    server.entries.push(
      ...serverEntries(101, 150, wanted),
      serverEntry('$9', wanted),
      serverEntry('$8', { ...wanted, senderId: '@b:t' }),
      serverEntry('$7', { senderId: '@a:t', hasFile: false }),
      serverEntry('$2', wanted)
    )
    const filter = {
      ...query('owner'),
      senderId: '@a:t',
      since: 1,
      hasFile: true
    }

    const next = await nextOf(search, filter)
    const second = await search('!a', filter, 'keyboard', next)

    expect(
      second.ok && second.messages.map(message => message.messageId)
    ).toEqual(['$9'])

    chatRepository.ignoredUsers = ['@a:t']
    const ignored = await search('!a', filter, 'keyboard', next)
    expect(ignored.ok && ignored.messages).toEqual([])

    chatRepository.ignoredUsers = []
    const later = await search('!a', { ...filter, since: 10 }, 'keyboard', next)
    expect(later.ok && later.messages).toEqual([])
  })

  it('has no next page without a server, in an encrypted room, or when the server fails', async () => {
    const without = setup({ hasServerSearch: false })
    expect(
      await without.search('!a', query('owner'), 'keyboard')
    ).toMatchObject({ ok: true, next: null })

    const encrypted = setup({ isEncrypted: true })
    encrypted.server.entries.push(...serverEntries(1, 60))
    expect(
      await encrypted.search('!a', query('owner'), 'keyboard')
    ).toMatchObject({ ok: true, next: null })

    const failing = setup()
    failing.server.error = new Error('M_UNKNOWN')
    expect(
      await failing.search('!a', query('owner'), 'keyboard')
    ).toMatchObject({ ok: true, next: null })
  })

  it('never asks the server for a next page of an encrypted room', async () => {
    const { search, server } = setup({ isEncrypted: true })

    await search('!a', query('owner'), 'keyboard', '50')

    expect(server.calls).toEqual([])
  })
})

describe('searchAllMessages, with the search of the server', () => {
  const setup = ({
    hasServerSearch = true,
    ...seed
  }: {
    hasServerSearch?: boolean
    messages?: Record<string, Message[]>
    olderPages?: Record<string, Message[][]>
  } = {}): {
    search: ReturnType<typeof makeSearchAllMessages>
    server: InMemoryServerSearch
    chatRepository: InMemoryChatRepository
    searchIndex: InMemorySearchIndex
  } => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [
        aRoom({ id: '!a', isEncrypted: false }),
        aRoom({ id: '!b', isEncrypted: false }),
        aRoom({ id: '!secret', isEncrypted: true })
      ],
      ...seed
    })
    const server = new InMemoryServerSearch()
    const searchIndex = new InMemorySearchIndex()
    return {
      search: makeSearchAllMessages({
        ...chatPorts(chatRepository),
        ...(hasServerSearch && { serverSearch: server }),
        searchIndex,
        analytics: new InMemoryAnalytics()
      }),
      server,
      chatRepository,
      searchIndex
    }
  }

  const idsOf = (result: {
    messages: readonly IndexedMessage[]
  }): readonly string[] => result.messages.map(message => message.messageId)

  it('adds what the server finds in the rooms in the clear, each message once, newest first', async () => {
    const { search, server } = setup({
      messages: { '!a': [makeMessage('$5', 'owner held here')] }
    })
    server.entries.push(
      serverEntry('$7', { roomId: '!b' }),
      serverEntry('$5'),
      serverEntry('$3')
    )

    expect(idsOf(await search('owner', ['!a', '!b']))).toEqual([
      '$7',
      '$5',
      '$3'
    ])
  })

  it('never sends the id of an encrypted or unknown room to the server', async () => {
    const { search, server } = setup()

    await search('owner', ['!a', '!secret', '!unknown', '!b'])

    expect(server.calls.length).toBeGreaterThan(0)
    expect(server.calls.flatMap(call => call.roomIds).sort()).toEqual([
      '!a',
      '!b'
    ])
  })

  it('does not ask the server when no asked room is in the clear', async () => {
    const { search, server } = setup()

    await search('owner', ['!secret', '!unknown'])

    expect(server.calls).toEqual([])
  })

  it('finds nothing outside the rooms it is asked about', async () => {
    const { search, server, searchIndex } = setup()
    await searchIndex.saveEntries([
      serverEntry('$9', { roomId: '!b' }),
      serverEntry('$4')
    ])
    server.entries.push(serverEntry('$8', { roomId: '!b' }))

    expect(idsOf(await search('owner', ['!a']))).toEqual(['$4'])
  })

  it('leaves out ignored people and what came before Delete chat, held or from the server', async () => {
    const { search, server, chatRepository, searchIndex } = setup()
    chatRepository.deletedChats = { '!a': { before_ts: 5 } }
    chatRepository.ignoredUsers = ['@ignored:t']
    await searchIndex.saveEntries([
      serverEntry('$9', { senderId: '@ignored:t' }),
      serverEntry('$2')
    ])
    server.entries.push(
      serverEntry('$8', { senderId: '@ignored:t' }),
      serverEntry('$7'),
      serverEntry('$3')
    )

    expect(idsOf(await search('owner', ['!a']))).toEqual(['$7'])
  })

  it('cuts nothing of what the device holds', async () => {
    const { search, searchIndex } = setup()
    await searchIndex.saveEntries(serverEntries(1, 30, { roomId: '!secret' }))

    expect(idsOf(await search('owner', ['!secret']))).toHaveLength(30)
  })

  it('gives the next page of the server when asked', async () => {
    const { search, server } = setup()
    server.entries.push(...serverEntries(1, 60))

    const first = await search('owner', ['!a', '!secret'])
    expect(first.messages).toHaveLength(50)
    expect(first.next).not.toBeNull()

    const second = await search('owner', ['!a', '!secret'], first.next ?? '')
    expect(idsOf(second)).toEqual(
      expect.arrayContaining(serverEntries(1, 10).map(e => e.messageId))
    )
    expect(second.next).toBeNull()
    expect(server.calls.at(-1)?.roomIds).toEqual(['!a'])
  })

  it.each(['!secret', '!unknown'])(
    'says it covered part of the history when %s has older messages',
    async roomId => {
      const { search } = setup({
        olderPages: { [roomId]: [[makeMessage('$1', 'lunch')]] }
      })

      expect(await search('owner', ['!a', roomId])).toMatchObject({
        isComplete: false
      })
    }
  )

  it('is complete when the server covers the rooms in the clear and the others are held whole', async () => {
    const { search } = setup({
      messages: { '!secret': [makeMessage('$5', 'owner')] },
      olderPages: { '!a': [[makeMessage('$1', 'lunch')]] }
    })

    expect(await search('owner', ['!a', '!secret'])).toMatchObject({
      isComplete: true
    })
  })

  it('without a server search, says rooms in the clear were not asked', async () => {
    const { search } = setup({
      hasServerSearch: false,
      messages: { '!a': [makeMessage('$5', 'owner')] }
    })

    const result = await search('owner', ['!a'])

    expect(result).toMatchObject({ isComplete: false, next: null })
    expect(idsOf(result)).toEqual(['$5'])
  })

  it('when the server fails, still gives what the device holds and says it is partial', async () => {
    const { search, server } = setup({
      messages: { '!a': [makeMessage('$5', 'owner')] }
    })
    server.error = new Error('M_UNKNOWN')

    const result = await search('owner', ['!a'])

    expect(result).toMatchObject({ isComplete: false })
    expect(idsOf(result)).toEqual(['$5'])
  })
})

describe('searchOlderMessages, replies inside threads', () => {
  it('finds a reply in a thread of an older page', async () => {
    const root = aMessage({
      id: '$1',
      text: 'the lease',
      sentAt: 1,
      thread: aThread({ threadId: '$1', replyCount: 1 })
    })
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$900', 'recent')] },
      olderPages: { '!a': [[root]] }
    })
    chatRepository.seedThread('$1', [root, makeMessage('$2', 'the owner')])
    const search = makeSearchOlderMessages({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics(),
      searchIndex: new InMemorySearchIndex()
    })

    const result = await search(
      '!a',
      query('owner'),
      new AbortController().signal
    )

    expect(
      result.ok && result.messages.map(message => message.messageId)
    ).toEqual(['$2'])
  })
})
