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

  it('counts a room marked unread before the sync brought its read state', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    await chatRepository.saveMarkedUnread('!a', true)

    const [entry] = await makeFetchRoomList({ ...chatPorts(chatRepository) })()

    expect(entry?.unread).toEqual({ unreadCount: 1, mentionCount: 0 })
  })

  it('lists nothing, and keeps nothing, until the first sync is read whole (D518)', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    const written: (readonly RoomListEntry[])[] = []
    const fetchRoomList = makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomListCache: {
        read: () => null,
        write: entries => written.push(entries)
      }
    })

    chatRepository.syncState = 'initial'
    const before = await fetchRoomList()
    chatRepository.syncState = 'ready'
    const after = await fetchRoomList()

    expect(before).toEqual([])
    expect(written).toHaveLength(1)
    expect(after.map(entry => entry.room.id)).toEqual(['!a'])
  })

  it('gives the last message of each room, and keeps it out of the storage', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')],
      messages: { '!a': [makeMessage(10), makeMessage(20)] }
    })
    let kept: readonly RoomListEntry[] = []
    const roomListCache = {
      read: () => null,
      write: (entries: readonly RoomListEntry[]) => {
        kept = entries
      }
    }

    const [entry] = await makeFetchRoomList({
      ...chatPorts(chatRepository),
      roomListCache
    })()

    expect(entry?.lastMessage).toMatchObject({ kind: 'text', sentAt: 20 })
    expect(kept.map(cached => cached.lastMessage)).toEqual([null])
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
