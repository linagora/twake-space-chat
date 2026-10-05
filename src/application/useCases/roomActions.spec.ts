import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'

import {
  makeSearchMessages,
  makeSetRoomMuted,
  SEARCH_MAX_PAGES
} from './roomActions'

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

describe('searchMessages', () => {
  const setup = (): {
    search: ReturnType<typeof makeSearchMessages>
    analytics: InMemoryAnalytics
  } => {
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$5', 'the quantum report')] },
      olderPages: {
        '!a': [
          [makeMessage('$1', 'quantum computing')],
          [makeMessage('$3', 'lunch'), makeMessage('$4', 'Quantum leap')]
        ]
      }
    })
    const analytics = new InMemoryAnalytics()
    return {
      search: makeSearchMessages({ chatRepository, analytics }),
      analytics
    }
  }

  it('reads the history back and finds the matches, newest first', async () => {
    const { search } = setup()

    const result = await search('!a', 'QUANTUM', 'keyboard')

    expect(result).toMatchObject({ ok: true, isComplete: true })
    expect(result.ok && result.messages.map(message => message.id)).toEqual([
      '$5',
      '$4',
      '$1'
    ])
  })

  it('never tracks what the user looks for', async () => {
    const { search, analytics } = setup()

    await search('!a', 'quantum', 'keyboard')

    expect(JSON.stringify(analytics.events)).not.toContain('quantum')
    expect(analytics.events.at(-1)).toEqual({
      name: 'room_search_completed',
      roomId: '!a',
      resultCount: 3,
      isComplete: true
    })
  })

  it('refuses an empty query', async () => {
    const { search } = setup()

    expect(await search('!a', '  ', 'keyboard')).toEqual({
      ok: false,
      error: 'empty_query'
    })
  })

  it('says when the history was not read to the end', async () => {
    const pages = Array.from({ length: SEARCH_MAX_PAGES + 5 }, (_, index) => [
      makeMessage(`$${String(index + 10)}`, 'filler')
    ])
    const chatRepository = new InMemoryChatRepository({
      messages: { '!a': [makeMessage('$99', 'filler')] },
      olderPages: { '!a': pages }
    })

    const result = await makeSearchMessages({
      chatRepository,
      analytics: new InMemoryAnalytics()
    })('!a', 'missing', 'keyboard')

    expect(result).toMatchObject({ ok: true, isComplete: false })
  })
})
