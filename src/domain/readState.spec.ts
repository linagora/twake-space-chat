import {
  chooseReceiptEvent,
  computeReceiptTargets,
  computeRoomUnread,
  computeSilentUnread,
  computeTotalUnread,
  emptyReadState,
  isRoomUnread,
  isUnread,
  listUnreadMentions,
  MAIN_TIMELINE,
  makeReadRoomState,
  shownUnreadCount,
  type RoomFlags,
  type RoomReadState,
  type ThreadReadState,
  type UnreadCount
} from './readState'

const makeThread = (
  overrides: Partial<ThreadReadState> = {}
): ThreadReadState => ({
  threadId: '$root',
  unreadCount: 0,
  mentionCount: 0,
  latestEventId: '$reply',
  isParticipating: true,
  ...overrides
})

const makeState = (overrides: Partial<RoomReadState> = {}): RoomReadState => ({
  roomId: '!room:twake.app',
  main: { unreadCount: 0, mentionCount: 0, latestEventId: '$main' },
  threads: [],
  ...overrides
})

describe('computeRoomUnread with the flags of the user', () => {
  const state = (): RoomReadState =>
    makeState({
      main: { unreadCount: 4, mentionCount: 1, latestEventId: '$main' }
    })

  it('counts only mentions in a muted room', () => {
    expect(
      computeRoomUnread(state(), {
        notificationLevel: 'mentions',
        isMarkedUnread: false,
        tag: null
      })
    ).toEqual({ unreadCount: 0, mentionCount: 1 })
  })

  it('counts nothing, mentions included, in a room that says nothing', () => {
    expect(
      computeRoomUnread(state(), {
        notificationLevel: 'none',
        isMarkedUnread: false,
        tag: null
      })
    ).toEqual({ unreadCount: 0, mentionCount: 0 })
  })

  // Clément, 2026-11-09: a room marked unread with nothing new shows a dot,
  // no number: its count stays the real one and it says it is marked
  it('keeps a room marked unread with nothing new at no count, marked', () => {
    const marked = computeRoomUnread(makeState(), {
      notificationLevel: 'all',
      isMarkedUnread: true,
      tag: null
    })

    expect(marked).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      isMarkedUnread: true
    })
    expect(isUnread(marked)).toBe(true)
  })

  it('counts the real messages of a room marked unread that has some', () => {
    const marked = computeRoomUnread(state(), {
      notificationLevel: 'all',
      isMarkedUnread: true,
      tag: null
    })

    expect(marked).toMatchObject({ unreadCount: 4, mentionCount: 1 })
  })

  it('keeps a muted room marked unread marked, at no count (its grey dot)', () => {
    const marked = computeRoomUnread(makeState(), {
      notificationLevel: 'mentions',
      isMarkedUnread: true,
      tag: null
    })

    expect(marked).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      isMarkedUnread: true
    })
  })

  it('adds nothing to the totals for a room marked unread', () => {
    const marked = computeRoomUnread(makeState(), {
      notificationLevel: 'all',
      isMarkedUnread: true,
      tag: null
    })
    const withTwo = computeRoomUnread(
      makeState({
        main: { unreadCount: 2, mentionCount: 0, latestEventId: '$main' }
      })
    )

    expect(computeTotalUnread([marked, withTwo]).unreadCount).toBe(2)
  })
})

describe('computeRoomUnread', () => {
  it('makes the room unread when a followed thread gets a reply', () => {
    const state = makeState({ threads: [makeThread({ unreadCount: 1 })] })

    const unread = computeRoomUnread(state)

    expect(unread).toEqual({ unreadCount: 1, mentionCount: 0 })
    expect(isUnread(unread)).toBe(true)
  })

  it('adds the followed threads to the main timeline', () => {
    const state = makeState({
      main: { unreadCount: 2, mentionCount: 1, latestEventId: '$main' },
      threads: [
        makeThread({ threadId: '$a', unreadCount: 3 }),
        makeThread({ threadId: '$b', unreadCount: 1, mentionCount: 1 })
      ]
    })

    expect(computeRoomUnread(state)).toEqual({
      unreadCount: 6,
      mentionCount: 2
    })
  })

  it('ignores the messages of a thread the user does not follow', () => {
    const state = makeState({
      threads: [makeThread({ unreadCount: 4, isParticipating: false })]
    })

    expect(isUnread(computeRoomUnread(state))).toBe(false)
  })

  it('counts a mention even in a thread the user does not follow', () => {
    const state = makeState({
      threads: [
        makeThread({ unreadCount: 4, mentionCount: 1, isParticipating: false })
      ]
    })

    expect(computeRoomUnread(state)).toEqual({
      unreadCount: 0,
      mentionCount: 1
    })
  })
})

describe('computeTotalUnread', () => {
  it('sums the rooms of a space', () => {
    expect(
      computeTotalUnread([
        { unreadCount: 2, mentionCount: 0 },
        { unreadCount: 1, mentionCount: 1 }
      ])
    ).toEqual({ unreadCount: 3, mentionCount: 1 })
  })

  it('is zero for no room', () => {
    expect(computeTotalUnread([])).toEqual({ unreadCount: 0, mentionCount: 0 })
  })
})

describe('computeReceiptTargets', () => {
  it('targets the main timeline and every unread thread', () => {
    const state = makeState({
      main: { unreadCount: 1, mentionCount: 0, latestEventId: '$main' },
      threads: [
        makeThread({ threadId: '$a', unreadCount: 2, latestEventId: '$a2' }),
        makeThread({ threadId: '$b', latestEventId: '$b1' }),
        makeThread({
          threadId: '$c',
          unreadCount: 1,
          latestEventId: '$c1',
          isParticipating: false
        })
      ]
    })

    expect(computeReceiptTargets(state)).toEqual([
      { threadId: 'main', eventId: '$main' },
      { threadId: '$a', eventId: '$a2' },
      { threadId: '$c', eventId: '$c1' }
    ])
  })

  it('targets nothing when everything is read', () => {
    expect(computeReceiptTargets(makeState())).toEqual([])
  })

  it('skips a timeline whose latest event is unknown', () => {
    const state = makeState({
      main: { unreadCount: 1, mentionCount: 0, latestEventId: null }
    })

    expect(computeReceiptTargets(state)).toEqual([])
  })
})

describe('makeReadRoomState', () => {
  it('leaves nothing unread, in the main timeline or in threads', () => {
    const state = makeState({
      main: { unreadCount: 1, mentionCount: 1, latestEventId: '$main' },
      threads: [
        makeThread({ unreadCount: 2, mentionCount: 1 }),
        makeThread({ threadId: '$c', unreadCount: 1, isParticipating: false })
      ]
    })

    const readState = makeReadRoomState(state)

    expect(isUnread(computeRoomUnread(readState))).toBe(false)
    expect(computeReceiptTargets(readState)).toEqual([])
  })
})

describe('computeSilentUnread', () => {
  const state = makeState({
    main: { unreadCount: 4, mentionCount: 1, latestEventId: '$main' }
  })
  const flags = (
    notificationLevel: 'all' | 'mentions' | 'none'
  ): RoomFlags => ({
    notificationLevel,
    isMarkedUnread: false,
    tag: null
  })

  it('holds the messages of a « mentions only » room, for its row alone', () => {
    expect(computeSilentUnread(state, flags('mentions'))).toBe(4)
  })

  it('holds nothing in a room that counts them or says nothing', () => {
    expect(computeSilentUnread(state, flags('all'))).toBe(0)
    expect(computeSilentUnread(state, flags('none'))).toBe(0)
  })
})

describe('chooseReceiptEvent', () => {
  const others = ['$a', '$b', '$c', '$d']

  it('reads up to what is shown, when it is unread', () => {
    expect(chooseReceiptEvent(others, 2, '$c')).toBe('$c')
    expect(chooseReceiptEvent(others, 2, '$d')).toBe('$d')
  })

  it('reads the one unread message once it is shown', () => {
    expect(chooseReceiptEvent(others, 1, '$d')).toBe('$d')
  })

  it('never goes back to what was read', () => {
    expect(chooseReceiptEvent(others, 2, '$b')).toBeNull()
  })

  it('has nothing to do with nothing unread, or nothing shown', () => {
    expect(chooseReceiptEvent(others, 0, '$d')).toBeNull()
    expect(chooseReceiptEvent(others, 2, null)).toBeNull()
  })

  it('takes every message held when more are unread than held', () => {
    expect(chooseReceiptEvent(others, 9, '$a')).toBe('$a')
  })

  it('ignores a message it does not hold', () => {
    expect(chooseReceiptEvent(others, 9, '$gone')).toBeNull()
  })
})

describe('isRoomUnread', () => {
  const none = { unreadCount: 0, mentionCount: 0 }

  it('counts what the row shows, the grey of « mentions only » too', () => {
    expect(isRoomUnread(none, undefined)).toBe(false)
    expect(isRoomUnread(none, 0)).toBe(false)
    expect(isRoomUnread(none, 3)).toBe(true)
    expect(isRoomUnread(none, 1)).toBe(true)
    expect(isRoomUnread({ unreadCount: 0, mentionCount: 1 }, 0)).toBe(true)
    expect(isRoomUnread({ unreadCount: 1, mentionCount: 0 }, 0)).toBe(true)
  })

  it('counts a room marked unread with nothing new', () => {
    const marked = { unreadCount: 0, mentionCount: 0, isMarkedUnread: true }
    expect(isRoomUnread(marked, undefined)).toBe(true)
  })
})

describe('shownUnreadCount: the count the row of a room shows', () => {
  const unread = (unreadCount: number): UnreadCount => ({
    unreadCount,
    mentionCount: 0
  })
  it.each([
    ['a room out of the list', undefined, 0],
    ['a room with unread messages', { unread: unread(3) }, 3],
    ['a muted room: its grey count', { unread: unread(0), silentCount: 2 }, 2],
    ['a muted room with nothing new', { unread: unread(0), silentCount: 0 }, 0],
    ['a room read', { unread: unread(0) }, 0],
    // A dot, no count: no « new messages » line either
    [
      'a room marked unread with nothing new',
      { unread: { ...unread(0), isMarkedUnread: true } },
      0
    ]
  ])('%s -> %i', (_name, entry, expected) => {
    expect(shownUnreadCount(entry)).toBe(expected)
  })
})

describe('emptyReadState', () => {
  it('knows nothing unread of a room the sync has not described yet', () => {
    const state = emptyReadState('!new:twake.app')
    expect(isUnread(state.main)).toBe(false)
    expect(computeReceiptTargets(state)).toEqual([])
  })
})

// « When someone tags me, I need to scroll all messages to find it »: the
// unread mentions of a room, the oldest first, wherever they are
describe('listUnreadMentions', () => {
  const state = (): RoomReadState =>
    makeState({
      main: {
        unreadCount: 3,
        mentionCount: 2,
        latestEventId: '$m2',
        mentions: [
          { eventId: '$m1', at: 20 },
          { eventId: '$m2', at: 40 }
        ]
      },
      threads: [
        makeThread({
          threadId: '$a',
          mentionCount: 1,
          mentions: [{ eventId: '$a1', at: 30 }]
        }),
        makeThread({
          threadId: '$b',
          isParticipating: false,
          mentionCount: 1,
          mentions: [{ eventId: '$b1', at: 10 }]
        })
      ]
    })
  const flags = (
    notificationLevel: RoomFlags['notificationLevel']
  ): RoomFlags => ({
    notificationLevel,
    isMarkedUnread: false,
    tag: null
  })

  it('orders them by time across the main timeline and the threads, one not followed too', () => {
    expect(listUnreadMentions(state())).toEqual([
      { threadId: '$b', eventId: '$b1', at: 10 },
      { threadId: MAIN_TIMELINE, eventId: '$m1', at: 20 },
      { threadId: '$a', eventId: '$a1', at: 30 },
      { threadId: MAIN_TIMELINE, eventId: '$m2', at: 40 }
    ])
  })

  it('lists as many as the row counts, in a « mentions only » room too', () => {
    const mentionsOnly = flags('mentions')

    expect(listUnreadMentions(state(), mentionsOnly)).toHaveLength(
      computeRoomUnread(state(), mentionsOnly).mentionCount
    )
    expect(listUnreadMentions(state(), mentionsOnly)).toHaveLength(4)
  })

  it('lists none in a room that says nothing, badging every message or not', () => {
    expect(listUnreadMentions(state(), flags('none'))).toEqual([])
    expect(
      listUnreadMentions(state(), {
        ...flags('none'),
        badgeEveryMessage: true
      })
    ).toEqual([])
  })

  it('lists none in a room with nothing unread', () => {
    expect(listUnreadMentions(makeState())).toEqual([])
  })

  it('lists none once the room is marked read', () => {
    expect(listUnreadMentions(makeReadRoomState(state()))).toEqual([])
  })
})
