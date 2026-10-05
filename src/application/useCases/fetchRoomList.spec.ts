import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'

import { makeFetchRoomList } from './fetchRoomList'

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
  reactions: []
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
})
