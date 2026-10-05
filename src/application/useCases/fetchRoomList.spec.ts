import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'

import { makeFetchRoomList, type RoomListEntry } from './fetchRoomList'

const makeRoom = (id: string): Room => ({
  id,
  name: id,
  kind: 'discussion',
  isSpace: false,
  postPowerLevel: 0,
  parentSpaceIds: []
})

const makeMessage = (sentAt: number): Message => ({
  id: `$${String(sentAt)}`,
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text: 'hi',
  html: null,
  undecryptable: null,
  attachment: null,
  sentAt,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

describe('fetchRoomList', () => {
  it('lists every room, the most recently active first', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!old'), makeRoom('!new'), makeRoom('!silent')],
      messages: { '!old': [makeMessage(10)], '!new': [makeMessage(20)] }
    })

    const list = await makeFetchRoomList({ chatRepository })()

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

    const [entry] = await makeFetchRoomList({ chatRepository })()

    expect(entry?.unread).toEqual({ unreadCount: 0, mentionCount: 0 })
  })

  it('counts a room marked unread before the sync brought its read state', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [makeRoom('!a')]
    })
    await chatRepository.saveMarkedUnread('!a', true)

    const [entry] = await makeFetchRoomList({ chatRepository })()

    expect(entry?.unread).toEqual({ unreadCount: 1, mentionCount: 0 })
  })

  it('shows the list of the last session until the first sync answers, then keeps the new one', async () => {
    const chatRepository = new InMemoryChatRepository({})
    let kept: readonly RoomListEntry[] | null = [
      {
        room: makeRoom('!kept'),
        unread: { unreadCount: 0, mentionCount: 0 },
        lastActivityAt: 1
      }
    ]
    const roomListCache = {
      read: () => kept,
      write: (entries: readonly RoomListEntry[]) => {
        kept = entries
      }
    }
    const fetchRoomList = makeFetchRoomList({ chatRepository, roomListCache })

    chatRepository.syncState = 'initial'
    const before = await fetchRoomList()
    chatRepository.syncState = 'ready'
    const after = await fetchRoomList()

    expect(before.map(entry => entry.room.id)).toEqual(['!kept'])
    expect(after).toEqual([])
    expect(kept).toEqual([])
  })
})
