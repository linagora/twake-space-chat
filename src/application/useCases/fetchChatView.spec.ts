import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message, type RoomInfo } from '@/domain/message'

import { makeFetchChatView } from './fetchChatView'

const INFO: RoomInfo = {
  roomId: '!a',
  name: 'B2B Admin Panel',
  avatarUrl: null,
  memberCount: 12,
  description: null,
  shareAlias: '#stayinparis:matrix.org',
  notificationLevel: 'all'
}

const MESSAGE: Message = {
  id: '$1',
  senderId: '@pierre:twake.app',
  senderName: 'Pierre Leblanc',
  senderAvatarUrl: null,
  isFromBot: false,
  text: 'how about we organize a quick chat meeting',
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: true,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
}

describe('fetchChatView', () => {
  it('gathers the info panel and the messages of the room', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [MESSAGE] }
    })

    const view = await makeFetchChatView({ chatRepository })('!a')

    expect(view).toEqual({
      info: INFO,
      messages: [MESSAGE],
      hasOlderMessages: false
    })
  })

  it('has nothing to show for a room it does not know', async () => {
    const chatRepository = new InMemoryChatRepository({})

    expect(await makeFetchChatView({ chatRepository })('!x')).toBe(null)
  })
})
