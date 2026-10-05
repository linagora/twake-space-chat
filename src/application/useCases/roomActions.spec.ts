import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type SearchFilter } from '@/domain/search'

import { makeSearchMessages, makeSetRoomMuted } from './roomActions'

const makeMessage = (id: string, text: string): Message => ({
  id,
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  text,
  html: null,
  undecryptable: null,
  attachment: null,
  sentAt: Number(id.slice(1)),
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

describe('setRoomMuted', () => {
  it('mutes the room and tracks the action and its success', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [
        {
          roomId: '!a',
          name: 'A',
          avatarUrl: null,
          memberCount: 1,
          description: null,
          shareAlias: null,
          isMuted: false
        }
      ]
    })
    const analytics = new InMemoryAnalytics()

    const result = await makeSetRoomMuted({ chatRepository, analytics })(
      '!a',
      true,
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect((await chatRepository.fetchRoomInfo('!a'))?.isMuted).toBe(true)
    expect(analytics.events.map(event => event.name)).toEqual([
      'room_mute_changed',
      'room_mute_succeeded'
    ])
  })

  it('fails for a room it does not know', async () => {
    const result = await makeSetRoomMuted({
      chatRepository: new InMemoryChatRepository({}),
      analytics: new InMemoryAnalytics()
    })('!x', true, 'pointer')

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
  })
})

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
      search: makeSearchMessages({ chatRepository, analytics, searchIndex }),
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
