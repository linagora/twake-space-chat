import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  computeRoomUnread,
  MAIN_TIMELINE,
  type RoomReadState
} from '@/domain/readState'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeMarkRoomAsRead,
  makeMarkRoomAsUnread,
  makeMarkSpaceAsRead,
  makeReadOnScreen,
  type ReadOnScreen,
  type MarkRoomAsRead
} from './markRoomAsRead'

const ROOM_ID = '!room:twake.app'

const UNREAD_STATE: RoomReadState = {
  roomId: ROOM_ID,
  main: { unreadCount: 1, mentionCount: 0, latestEventId: '$main' },
  threads: [
    {
      threadId: '$root',
      unreadCount: 2,
      mentionCount: 1,
      latestEventId: '$reply',
      isParticipating: true
    }
  ]
}

interface Setup {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  markRoomAsRead: MarkRoomAsRead
}

const setup = (readStates: RoomReadState[] = [UNREAD_STATE]): Setup => {
  const chatRepository = new InMemoryChatRepository({ readStates })
  const analytics = new InMemoryAnalytics()
  const markRoomAsRead = makeMarkRoomAsRead({
    ...chatPorts(chatRepository),
    analytics
  })
  return { ...chatPorts(chatRepository), analytics, markRoomAsRead }
}

describe('markRoomAsRead', () => {
  it('sends a receipt for the main timeline and for the unread thread', async () => {
    const { chatRepository, markRoomAsRead } = setup()

    const result = await markRoomAsRead(ROOM_ID, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(chatRepository.savedReadReceipts).toEqual([
      {
        roomId: ROOM_ID,
        targets: [
          { threadId: 'main', eventId: '$main' },
          { threadId: '$root', eventId: '$reply' }
        ]
      }
    ])
  })

  it('leaves nothing unread in the room', async () => {
    const { chatRepository, markRoomAsRead } = setup()

    await markRoomAsRead(ROOM_ID, 'pointer')

    const readState = await chatRepository.fetchRoomReadState(ROOM_ID)
    expect(readState && computeRoomUnread(readState)).toEqual({
      unreadCount: 0,
      mentionCount: 0
    })
  })

  it('tracks the action and its success', async () => {
    const { analytics, markRoomAsRead } = setup()

    await markRoomAsRead(ROOM_ID, 'keyboard')

    expect(analytics.events).toEqual([
      { name: 'room_marked_read', roomId: ROOM_ID, input: 'keyboard' },
      { name: 'room_marked_read_succeeded', roomId: ROOM_ID, receiptCount: 2 }
    ])
  })

  it('sends nothing when the room is already read', async () => {
    const { chatRepository, analytics, markRoomAsRead } = setup([
      {
        ...UNREAD_STATE,
        main: { ...UNREAD_STATE.main, unreadCount: 0 },
        threads: []
      }
    ])

    const result = await markRoomAsRead(ROOM_ID, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(chatRepository.savedReadReceipts).toEqual([])
    expect(analytics.events.at(-1)).toEqual({
      name: 'room_marked_read_succeeded',
      roomId: ROOM_ID,
      receiptCount: 0
    })
  })

  it('fails and tracks the error code when the receipts cannot be saved', async () => {
    const { chatRepository, analytics, markRoomAsRead } = setup()
    chatRepository.failSavingWith('request_failed')

    const result = await markRoomAsRead(ROOM_ID, 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'room_marked_read_failed',
      roomId: ROOM_ID,
      errorCode: 'request_failed'
    })
  })

  it('fails for a room it does not know', async () => {
    const { analytics, markRoomAsRead } = setup([])

    const result = await markRoomAsRead(ROOM_ID, 'pointer')

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'room_marked_read_failed',
      roomId: ROOM_ID,
      errorCode: 'room_not_found'
    })
  })
})

describe('markRoomAsUnread', () => {
  it('marks the room unread until it is read again', async () => {
    const { chatRepository, analytics, markRoomAsRead } = setup()
    const markRoomAsUnread = makeMarkRoomAsUnread({
      ...chatPorts(chatRepository),
      analytics
    })

    await markRoomAsUnread(ROOM_ID, 'pointer')
    const marked = await chatRepository.fetchRoomFlags(ROOM_ID)
    await markRoomAsRead(ROOM_ID, 'pointer')
    const read = await chatRepository.fetchRoomFlags(ROOM_ID)

    expect(marked.isMarkedUnread).toBe(true)
    expect(read.isMarkedUnread).toBe(false)
    expect(analytics.events[0]).toEqual({
      name: 'room_marked_unread',
      roomId: ROOM_ID,
      input: 'pointer'
    })
  })
})

describe('markSpaceAsRead', () => {
  it('reads the space and each of its rooms', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!c', name: 'C', parentSpaceIds: ['!s'] })],
      readStates: [
        {
          roomId: '!c',
          main: { unreadCount: 2, mentionCount: 0, latestEventId: '$c' },
          threads: []
        }
      ]
    })
    const analytics = new InMemoryAnalytics()
    const markRoomAsRead = makeMarkRoomAsRead({
      ...chatPorts(chatRepository),
      analytics
    })

    await makeMarkSpaceAsRead({
      ...chatPorts(chatRepository),
      analytics,
      markRoomAsRead
    })('!s', 'pointer')

    expect(chatRepository.savedReadReceipts.map(saved => saved.roomId)).toEqual(
      ['!c']
    )
    expect(analytics.events[0]).toEqual({
      name: 'space_marked_read',
      roomId: '!s',
      roomCount: 1,
      input: 'pointer'
    })
  })

  it('reads the rooms of its sub-spaces too, as its folded row counts them', async () => {
    const unread = (roomId: string): RoomReadState => ({
      roomId,
      main: { unreadCount: 1, mentionCount: 0, latestEventId: `$${roomId}` },
      threads: []
    })
    const chatRepository = new InMemoryChatRepository({
      rooms: [
        aRoom({ id: '!sub', isSpace: true, parentSpaceIds: ['!s'] }),
        aRoom({ id: '!c', parentSpaceIds: ['!sub'] })
      ],
      readStates: [unread('!s'), unread('!sub'), unread('!c')]
    })
    const analytics = new InMemoryAnalytics()
    const markRoomAsRead = makeMarkRoomAsRead({
      ...chatPorts(chatRepository),
      analytics
    })

    const result = await makeMarkSpaceAsRead({
      ...chatPorts(chatRepository),
      analytics,
      markRoomAsRead
    })('!s', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(
      chatRepository.savedReadReceipts.map(saved => saved.roomId).sort()
    ).toEqual(['!c', '!s', '!sub'])
  })

  it('fails when a room could not be read', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!c', parentSpaceIds: ['!s'] })]
    })
    const analytics = new InMemoryAnalytics()

    const result = await makeMarkSpaceAsRead({
      ...chatPorts(chatRepository),
      analytics,
      markRoomAsRead: makeMarkRoomAsRead({
        ...chatPorts(chatRepository),
        analytics
      })
    })('!s', 'pointer')

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
  })
})

describe('readOnScreen', () => {
  const others = ['$old', '$new', '$main']
  const setupRead = (
    flagged = false,
    unreadCount = 2
  ): {
    chatRepository: InMemoryChatRepository
    analytics: InMemoryAnalytics
    saveMarkedUnread: jest.SpyInstance
    readOnScreen: ReadOnScreen
  } => {
    const chatRepository = new InMemoryChatRepository({
      readStates: [
        { ...UNREAD_STATE, main: { ...UNREAD_STATE.main, unreadCount } }
      ]
    })
    const analytics = new InMemoryAnalytics()
    const ports = chatPorts(chatRepository)
    const saveMarkedUnread = jest.spyOn(ports.roomList, 'saveMarkedUnread')
    jest.spyOn(ports.roomList, 'fetchRoomFlags').mockResolvedValue({
      notificationLevel: 'all',
      isMarkedUnread: flagged,
      tag: null
    })
    return {
      chatRepository,
      analytics,
      saveMarkedUnread,
      readOnScreen: makeReadOnScreen({ ...ports, analytics })
    }
  }

  it('sends the receipt of the main timeline alone, up to what is shown', async () => {
    const { chatRepository, readOnScreen } = setupRead()

    const result = await readOnScreen(ROOM_ID, {
      threadId: 'main',
      shownId: '$new',
      orderedIds: others,
      isAtEnd: false,
      isOpening: false
    })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.savedReadReceipts).toEqual([
      { roomId: ROOM_ID, targets: [{ threadId: 'main', eventId: '$new' }] }
    ])
  })

  it('sends the receipt of a thread alone, from its own count', async () => {
    const { chatRepository, readOnScreen } = setupRead()

    await readOnScreen(ROOM_ID, {
      threadId: '$root',
      shownId: '$reply',
      orderedIds: ['$first', '$reply'],
      isAtEnd: false,
      isOpening: false
    })

    expect(chatRepository.savedReadReceipts).toEqual([
      { roomId: ROOM_ID, targets: [{ threadId: '$root', eventId: '$reply' }] }
    ])
  })

  it('sends nothing for a thread it does not know', async () => {
    const { chatRepository, readOnScreen } = setupRead()

    const result = await readOnScreen(ROOM_ID, {
      threadId: '$gone',
      shownId: '$reply',
      orderedIds: ['$reply'],
      isAtEnd: false,
      isOpening: false
    })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.savedReadReceipts).toEqual([])
  })

  it('never goes back for a request no timeline shows (D268)', async () => {
    const chatRepository = new InMemoryChatRepository({
      readStates: [
        {
          ...UNREAD_STATE,
          main: { ...UNREAD_STATE.main, unreadCount: 2, requestCount: 1 }
        }
      ]
    })
    const readOnScreen = makeReadOnScreen({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })

    await readOnScreen(ROOM_ID, {
      threadId: MAIN_TIMELINE,
      shownId: '$new',
      orderedIds: others,
      isAtEnd: false,
      isOpening: false
    })

    // Of the two unread, one is the request: only `$main` is a message unread
    expect(chatRepository.savedReadReceipts).toEqual([])
  })

  it('sends nothing for what was read already', async () => {
    const { chatRepository, analytics, readOnScreen } = setupRead()

    const result = await readOnScreen(ROOM_ID, {
      threadId: 'main',
      shownId: '$older',
      orderedIds: ['$older', ...others],
      isAtEnd: false,
      isOpening: false
    })

    expect(result).toEqual({ ok: true })
    expect(chatRepository.savedReadReceipts).toEqual([])
    expect(analytics.events).toEqual([])
  })

  it('tracks each receipt sent', async () => {
    const { analytics, readOnScreen } = setupRead()

    await readOnScreen(ROOM_ID, {
      threadId: 'main',
      shownId: '$new',
      orderedIds: others,
      isAtEnd: false,
      isOpening: false
    })

    expect(analytics.events).toEqual([
      { name: 'room_marked_read', roomId: ROOM_ID, input: 'pointer' },
      { name: 'room_marked_read_succeeded', roomId: ROOM_ID, receiptCount: 1 }
    ])
  })

  it('answers a room it does not know', async () => {
    const { readOnScreen } = setupRead()

    const result = await readOnScreen('!other:twake.app', {
      threadId: 'main',
      shownId: '$new',
      orderedIds: others,
      isAtEnd: false,
      isOpening: false
    })

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
  })

  it('answers a receipt the server refused, and tracks it', async () => {
    const { chatRepository, analytics, readOnScreen } = setupRead()
    chatRepository.failSavingWith('request_failed')

    const result = await readOnScreen(ROOM_ID, {
      threadId: 'main',
      shownId: '$new',
      orderedIds: others,
      isAtEnd: false,
      isOpening: false
    })

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'room_marked_read_failed',
      roomId: ROOM_ID,
      errorCode: 'request_failed'
    })
  })

  describe('at the end of the timeline', () => {
    it('goes to its latest event: what has no message, a request of an assistant', async () => {
      const { chatRepository, readOnScreen } = setupRead()

      await readOnScreen(ROOM_ID, {
        threadId: 'main',
        shownId: '$new',
        orderedIds: ['$old', '$new'],
        isAtEnd: true,
        isOpening: false
      })

      expect(chatRepository.savedReadReceipts).toEqual([
        { roomId: ROOM_ID, targets: [{ threadId: 'main', eventId: '$main' }] }
      ])
    })

    it('goes there with no message of others at all', async () => {
      const { chatRepository, readOnScreen } = setupRead()

      await readOnScreen(ROOM_ID, {
        threadId: 'main',
        shownId: null,
        orderedIds: [],
        isAtEnd: true,
        isOpening: false
      })

      expect(chatRepository.savedReadReceipts).toEqual([
        { roomId: ROOM_ID, targets: [{ threadId: 'main', eventId: '$main' }] }
      ])
    })

    it('sends nothing with nothing unread', async () => {
      const { chatRepository, readOnScreen } = setupRead(false, 0)

      await readOnScreen(ROOM_ID, {
        threadId: 'main',
        shownId: '$main',
        orderedIds: others,
        isAtEnd: true,
        isOpening: false
      })

      expect(chatRepository.savedReadReceipts).toEqual([])
    })
  })

  describe('of a room marked unread', () => {
    const opening = {
      shownId: null,
      orderedIds: [],
      isAtEnd: false,
      isOpening: true
    }

    it('clears the mark as the room opens, as the spec asks', async () => {
      const { saveMarkedUnread, readOnScreen } = setupRead(true)

      await readOnScreen(ROOM_ID, { threadId: 'main', ...opening })

      expect(saveMarkedUnread).toHaveBeenCalledWith(ROOM_ID, false)
    })

    it('keeps it once open: the user just marked it', async () => {
      const { saveMarkedUnread, readOnScreen } = setupRead(true)

      await readOnScreen(ROOM_ID, {
        threadId: 'main',
        ...opening,
        isOpening: false
      })

      expect(saveMarkedUnread).not.toHaveBeenCalled()
    })

    it('keeps it for a thread that opens', async () => {
      const { saveMarkedUnread, readOnScreen } = setupRead(true)

      await readOnScreen(ROOM_ID, { threadId: '$root', ...opening })

      expect(saveMarkedUnread).not.toHaveBeenCalled()
    })
  })
})
