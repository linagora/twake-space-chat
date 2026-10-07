import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Message } from '@/domain/message'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'

import {
  makeSaveNotificationSettings,
  makeSavePrivateReceipts,
  makeSearchAllMessages,
  makeSearchMessages,
  makeSetNotificationLevel,
  makeSetRoomTag
} from './roomActions'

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
  sentAt: Number(id.slice(1)),
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

describe('setNotificationLevel', () => {
  it('sets the level of the room and tracks the action and its success', async () => {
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
      ]
    })
    const analytics = new InMemoryAnalytics()

    const result = await makeSetNotificationLevel({
      chatRepository,
      analytics
    })('!a', 'mentions', 'pointer')

    expect(result).toEqual({ ok: true })
    expect((await chatRepository.fetchRoomInfo('!a'))?.notificationLevel).toBe(
      'mentions'
    )
    expect((await chatRepository.fetchRoomFlags('!a')).notificationLevel).toBe(
      'mentions'
    )
    expect(analytics.events[0]).toEqual({
      name: 'room_notifications_changed',
      roomId: '!a',
      level: 'mentions',
      input: 'pointer'
    })
  })

  it('fails for a room it does not know', async () => {
    const result = await makeSetNotificationLevel({
      chatRepository: new InMemoryChatRepository({}),
      analytics: new InMemoryAnalytics()
    })('!x', 'none', 'pointer')

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
  })
})

describe('setRoomTag', () => {
  it('files a room among the favourites, then back by its kind, tracking both', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const setRoomTag = makeSetRoomTag({ chatRepository, analytics })

    expect(await setRoomTag('!a', 'favourite', 'pointer')).toEqual({ ok: true })
    expect((await chatRepository.fetchRoomFlags('!a')).tag).toBe('favourite')

    await setRoomTag('!a', null, 'keyboard')
    expect((await chatRepository.fetchRoomFlags('!a')).tag).toBeNull()
    expect(analytics.events).toEqual([
      {
        name: 'room_tag_changed',
        roomId: '!a',
        tag: 'favourite',
        input: 'pointer'
      },
      { name: 'room_tag_changed', roomId: '!a', tag: 'none', input: 'keyboard' }
    ])
  })
})

describe('saveNotificationSettings', () => {
  it('saves the defaults of the account and tracks them', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const settings = { directMessages: 'all', groups: 'mentions' } as const

    await makeSaveNotificationSettings({ chatRepository, analytics })(
      settings,
      'pointer'
    )

    expect(await chatRepository.fetchNotificationSettings()).toEqual(settings)
    expect(analytics.events[0]).toMatchObject({
      name: 'notification_settings_changed',
      groups: 'mentions'
    })
  })
})

describe('savePrivateReceipts', () => {
  it('saves the choice and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    await makeSavePrivateReceipts({ chatRepository, analytics })(
      true,
      'pointer'
    )

    expect(await chatRepository.fetchPrivateReceipts()).toBe(true)
    expect(analytics.events[0]).toMatchObject({
      name: 'private_receipts_changed',
      isPrivate: true
    })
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
    const search = makeSearchAllMessages({ chatRepository, searchIndex })

    const found = await search('quantum', ['!c'])
    expect(found.map(message => message.messageId)).toEqual(['$9', '$2', '$1'])
    expect(await search('  ', ['!c'])).toEqual([])
  })
})
