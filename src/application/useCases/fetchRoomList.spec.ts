import { type RoomListItem } from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchRoomList } from './fetchRoomList'

const makeRoom = (id: string): Room => aRoom({ id, name: id })

const makeMessage = (sentAt: number): Message =>
  aMessage({ id: `$${String(sentAt)}`, sentAt })

describe('fetchRoomList', () => {
  it('says which rooms the user filed as favourite or low priority', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!fav'), makeRoom('!low'), makeRoom('!plain')]
    })
    await chatRepository.saveRoomTag('!fav', 'favourite')
    await chatRepository.saveRoomTag('!low', 'low_priority')

    const list = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(
      Object.fromEntries(list.map(entry => [entry.room.id, entry.tag]))
    ).toEqual({ '!fav': 'favourite', '!low': 'low_priority', '!plain': null })
  })

  it('lists every room, the most recently active first', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!old'), makeRoom('!new'), makeRoom('!silent')],
      messages: { '!old': [makeMessage(10)], '!new': [makeMessage(20)] }
    })

    const list = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(list.map(entry => entry.room.id)).toEqual([
      '!new',
      '!old',
      '!silent'
    ])
  })

  it('shows nothing unread for a room without read state', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })

    const [entry] = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(entry?.unread).toEqual({ unreadCount: 0, mentionCount: 0 })
  })

  // A dot, no count (Clément, 2026-11-09)
  it('marks a room marked unread before the sync brought its read state, at no count', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    await chatRepository.saveMarkedUnread('!a', true)

    const [entry] = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(entry?.unread).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      isMarkedUnread: true
    })
  })

  it('lists nothing until the first sync is read whole (D518)', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    const fetchRoomList = makeFetchRoomList({ ...chatPorts(chatRepository) })

    chatRepository.syncState = 'initial'
    const before = await fetchRoomList()
    chatRepository.syncState = 'ready'
    const after = await fetchRoomList()

    expect(before).toEqual([])
    expect(after.map(entry => entry.room.id)).toEqual(['!a'])
  })

  it('gives the last message of each room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')],
      messages: { '!a': [makeMessage(10), makeMessage(20)] }
    })

    const [entry] = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(entry?.lastMessage).toMatchObject({ kind: 'text', sentAt: 20 })
  })

  it('tells a muted room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    chatRepository.flags.set('!a', {
      notificationLevel: 'mentions',
      isMarkedUnread: false,
      tag: null
    })

    const [entry] = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(entry?.notificationLevel).toBe('mentions')
  })

  it('leaves out a deleted chat until a newer message arrives', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!gone'), makeRoom('!back'), makeRoom('!kept')],
      messages: {
        '!gone': [makeMessage(10)],
        '!back': [makeMessage(30)],
        '!kept': [makeMessage(10)]
      }
    })
    await chatRepository.saveDeletedChat('!gone', 10)
    await chatRepository.saveDeletedChat('!back', 20)

    const list = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(list.map(entry => entry.room.id).sort()).toEqual(['!back', '!kept'])
  })
})

// Clément, 2026-11-20 (evening): an empty duplicate DM is hidden while it is
// empty, never left: the other person, on a client that has not moved to the
// conversation, may still write there, and that message must be seen
describe('fetchRoomList, the empty duplicates of a direct message', () => {
  const BOB = '@bob:t'
  const CAROL = '@carol:t'

  const direct = (id: string, directUserId: string): Room =>
    aRoom({ id, name: 'Bob', kind: 'direct', directUserId })

  /** The real shape: the empty DM an old client made, and the adopted one. */
  const EMPTY_DM = direct('!SDsqempty:t', BOB)
  const ADOPTED = direct('!adopted:t', BOB)
  const talk = { '!adopted:t': [makeMessage(10), makeMessage(20)] }

  const listed = async (
    chatRepository: InMemoryChatRepository
  ): Promise<string[]> =>
    (await makeFetchRoomList({ ...chatPorts(chatRepository) })())
      .map(entry => entry.room.id)
      .sort()

  it('leaves out an empty direct room of a person whose other direct room holds messages', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: talk
    })

    await expect(listed(chatRepository)).resolves.toEqual(['!adopted:t'])
  })

  // The adapter dates a room with no message by its creation: the empty DM,
  // made after the last message of the old one, is the newest row
  it('leaves out the empty direct room even when it was made after the last message of the other', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: talk
    })
    const items = await chatRepository.fetchRoomList()
    const roomList = {
      fetchRoomList: () =>
        Promise.resolve(
          items.map(item =>
            item.room.id === EMPTY_DM.id
              ? { ...item, lastActivityAt: 1_000 }
              : item
          )
        ),
      fetchRoomReadStates:
        chatRepository.fetchRoomReadStates.bind(chatRepository)
    }

    const list = await makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomList
    })()

    expect(list.map(entry => entry.room.id)).toEqual(['!adopted:t'])
  })

  it.each([
    ['they write', false],
    ['the user writes', true]
  ])(
    'lists the empty direct room again, beside the other, as soon as %s in it',
    async (_, isOwn) => {
      const chatRepository = new InMemoryChatRepository({
        rooms: [EMPTY_DM, ADOPTED],
        messages: {
          ...talk,
          '!SDsqempty:t': [aMessage({ id: '$late', sentAt: 30, isOwn })]
        }
      })

      await expect(listed(chatRepository)).resolves.toEqual([
        '!SDsqempty:t',
        '!adopted:t'
      ])
    }
  )

  it('counts the message the person writes in the empty direct room as unread, as in any room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: {
        ...talk,
        '!SDsqempty:t': [aMessage({ id: '$late', sentAt: 30 })]
      },
      readStates: [
        {
          roomId: '!SDsqempty:t',
          main: { unreadCount: 1, mentionCount: 0, latestEventId: '$late' },
          threads: []
        }
      ]
    })

    const list = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(list[0]?.room.id).toBe('!SDsqempty:t')
    expect(list[0]?.unread).toEqual({ unreadCount: 1, mentionCount: 0 })
  })

  it('lists an empty direct room that is the only one with the person (a new DM)', async () => {
    const chatRepository = new InMemoryChatRepository({ rooms: [EMPTY_DM] })

    await expect(listed(chatRepository)).resolves.toEqual(['!SDsqempty:t'])
  })

  // Neither holds a message: hiding one would follow no rule of the need,
  // both stay until one of them is written in
  it('lists both empty direct rooms of a person when no room with them holds a message', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, direct('!emptytoo:t', BOB)]
    })

    await expect(listed(chatRepository)).resolves.toEqual([
      '!SDsqempty:t',
      '!emptytoo:t'
    ])
  })

  it('lists the empty direct room of a person when only someone else has a direct room with messages', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, direct('!carol:t', CAROL)],
      messages: { '!carol:t': [makeMessage(10)] }
    })

    await expect(listed(chatRepository)).resolves.toEqual([
      '!SDsqempty:t',
      '!carol:t'
    ])
  })

  it('lists the empty direct room of a person whose room with messages is a group, not a direct room', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, aRoom({ id: '!grp:t', name: 'Bob' })],
      messages: { '!grp:t': [makeMessage(10)] }
    })

    await expect(listed(chatRepository)).resolves.toEqual([
      '!SDsqempty:t',
      '!grp:t'
    ])
  })

  it.each<[string, Room]>([
    ['a group', aRoom({ id: '!empty:t', name: 'Team' })],
    [
      'a channel of a space',
      aRoom({ id: '!empty:t', parentSpaceIds: ['!s:t'] })
    ],
    ['a broadcast', aRoom({ id: '!empty:t', kind: 'broadcast' })],
    ['a space', aRoom({ id: '!empty:t', isSpace: true, parentSpaceIds: [] })]
  ])(
    'never leaves out %s with no message, beside the direct room with messages',
    async (_, empty) => {
      const chatRepository = new InMemoryChatRepository({
        rooms: [empty, ADOPTED],
        messages: talk
      })

      await expect(listed(chatRepository)).resolves.toEqual([
        '!adopted:t',
        '!empty:t'
      ])
    }
  )

  // Lead, 2026-11-21: `lastMessage: null` also means « no message in the
  // window loaded », its last message read later (beyond the sync). Only a
  // room known empty is left out. Assumed seam: the reader tells it with
  // `isKnownEmpty: true` on the item (its loaded timeline starts at
  // m.room.create and holds nothing that lists a room); absent is unknown.
  const withItems = (
    chatRepository: InMemoryChatRepository,
    change: (item: RoomListItem) => object
  ): Pick<RoomList, 'fetchRoomList' | 'fetchRoomReadStates'> => ({
    fetchRoomList: async () =>
      (await chatRepository.fetchRoomList()).map(item => ({
        ...item,
        ...change(item)
      })),
    fetchRoomReadStates: chatRepository.fetchRoomReadStates.bind(chatRepository)
  })

  it('lists a direct room with no message loaded yet, not known to be empty, beside the other with messages', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: talk
    })
    // Its loaded timeline does not reach its creation: a message may be older
    const roomList = withItems(chatRepository, item =>
      item.room.id === EMPTY_DM.id ? { isKnownEmpty: false } : {}
    )

    const list = await makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomList
    })()

    expect(list.map(entry => entry.room.id).sort()).toEqual([
      '!SDsqempty:t',
      '!adopted:t'
    ])
  })

  it.each([
    ['an unread count', { unreadCount: 2, mentionCount: 0 }],
    // A missed call counts as a mention until read (D577)
    ['a mention', { unreadCount: 1, mentionCount: 1 }]
  ])('never leaves out an empty direct room that has %s', async (_, count) => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: talk,
      readStates: [
        {
          roomId: EMPTY_DM.id,
          main: { ...count, latestEventId: '$ring' },
          threads: []
        }
      ]
    })

    const list = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(list.find(entry => entry.room.id === EMPTY_DM.id)?.unread).toEqual(
      count
    )
  })

  // Assumed: a room the user marked unread has something to read too
  it('never leaves out an empty direct room the user marked unread', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [EMPTY_DM, ADOPTED],
      messages: talk
    })
    await chatRepository.saveMarkedUnread(EMPTY_DM.id, true)

    await expect(listed(chatRepository)).resolves.toEqual([
      '!SDsqempty:t',
      '!adopted:t'
    ])
  })

  it('never leaves out a direct room with a message, even beside another with messages for the same person', async () => {
    const older = direct('!older:t', BOB)
    const chatRepository = new InMemoryChatRepository({
      rooms: [older, ADOPTED],
      messages: { ...talk, '!older:t': [makeMessage(5)] }
    })

    await expect(listed(chatRepository)).resolves.toEqual([
      '!adopted:t',
      '!older:t'
    ])
  })
})

describe('fetchRoomList, a room that arrives between its two reads', () => {
  it('lists the room the read states do not know yet, with nothing unread, the default level and no folder', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!late'), makeRoom('!known')],
      messages: { '!late': [makeMessage(20)], '!known': [makeMessage(10)] },
      readStates: [
        {
          roomId: '!known',
          main: { unreadCount: 3, mentionCount: 0, latestEventId: null },
          threads: []
        }
      ]
    })
    chatRepository.flags.set('!known', {
      notificationLevel: 'mentions',
      isMarkedUnread: false,
      tag: null
    })
    await chatRepository.saveRoomFolder('!known', 'Work', true)

    const list = await makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomList: {
        fetchRoomList: chatRepository.fetchRoomList.bind(chatRepository),
        fetchRoomReadStates: async () =>
          (await chatRepository.fetchRoomReadStates()).filter(
            entry => entry.roomId !== '!late'
          )
      }
    })()

    expect(list.map(entry => entry.room.id)).toEqual(['!late', '!known'])
    expect(list[0]).toMatchObject({
      unread: { unreadCount: 0, mentionCount: 0 },
      notificationLevel: 'all',
      folders: []
    })
    expect(list[1]).toMatchObject({
      notificationLevel: 'mentions',
      folders: ['Work']
    })
  })
})

// The port lives in the shared worker: every call is a round trip (D19)
describe('fetchRoomList, the calls it costs', () => {
  /**
   * The list of `count` rooms, the oldest first in the port, each filed or
   * read its own way, and how many times the room list port was asked.
   */
  const listRooms = async (
    count: number
  ): Promise<{ calls: number; list: readonly RoomListEntry[] }> => {
    const ids = Array.from(
      { length: count },
      (_, index) => `!r${String(index)}`
    )
    const chatRepository = new InMemoryChatRepository({
      rooms: ids.map(makeRoom),
      messages: Object.fromEntries(
        ids.map((id, index) => [id, [makeMessage(index + 1)]])
      ),
      readStates: [
        {
          roomId: '!r3',
          main: { unreadCount: 3, mentionCount: 0, latestEventId: null },
          threads: []
        }
      ]
    })
    await chatRepository.saveMarkedUnread('!r0', true)
    chatRepository.flags.set('!r1', {
      notificationLevel: 'mentions',
      isMarkedUnread: false,
      tag: null
    })
    await chatRepository.saveRoomFolder('!r2', 'Work', true)
    let calls = 0
    // Counted at the door of the port: what the fake calls on itself is not
    // a round trip
    const roomList = new Proxy(chatRepository, {
      get: (target, key) => {
        const value: unknown = Reflect.get(target, key, target)
        if (typeof value !== 'function') return value
        return (...args: unknown[]): unknown => {
          calls += 1
          return Reflect.apply(value, target, args)
        }
      }
    })
    const list = await makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomList
    })()
    return { calls, list }
  }

  it('asks the room list port as many times for 40 rooms as for 5', async () => {
    const few = await listRooms(5)
    const many = await listRooms(40)

    expect(many.list).toHaveLength(40)
    expect(many.calls).toBe(few.calls)
  })

  it('gives each of 40 rooms its own unread count, level and folders', async () => {
    const { list } = await listRooms(40)
    const byId = new Map(list.map(entry => [entry.room.id, entry]))

    expect(list[0]?.room.id).toBe('!r39')
    expect(byId.get('!r0')?.unread.isMarkedUnread).toBe(true)
    expect(byId.get('!r1')?.notificationLevel).toBe('mentions')
    expect(byId.get('!r2')?.folders).toEqual(['Work'])
    expect(byId.get('!r3')?.unread.unreadCount).toBe(3)
    expect(byId.get('!r4')).toMatchObject({
      unread: { unreadCount: 0, mentionCount: 0 },
      notificationLevel: 'all',
      folders: []
    })
  })
})
