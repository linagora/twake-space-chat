import { type Message, type RoomInfo } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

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

const MESSAGE: Message = aMessage({
  senderId: '@pierre:twake.app',
  senderName: 'Pierre Leblanc',
  text: 'how about we organize a quick chat meeting',
  isReadByOthers: true
})

describe('fetchChatView', () => {
  it('gathers the info panel and the messages of the room', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [MESSAGE] }
    })

    const view = await makeFetchChatView({ ...chatPorts(chatRepository) })('!a')

    expect(view).toEqual({
      info: INFO,
      messages: [MESSAGE],
      lines: [],
      hasOlderMessages: false
    })
  })

  // #583: the sync window of a channel holds member joins only, while the
  // room list shows its last message, asked to the server
  it('reads the history back to a message when the sync window has none', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [] },
      // Popped from the end: two pages of state events, then the message
      olderPages: { '!a': [[MESSAGE], [], []] }
    })

    const view = await makeFetchChatView({ ...chatPorts(chatRepository) })('!a')

    expect(view?.messages).toEqual([MESSAGE])
    expect(view?.hasOlderMessages).toBe(false)
  })

  it('stops reading back after a few pages without a message', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [] },
      olderPages: { '!a': Array.from({ length: 50 }, () => []) }
    })
    const saveOlder = jest.spyOn(chatRepository, 'saveOlderMessages')

    const view = await makeFetchChatView({ ...chatPorts(chatRepository) })('!a')

    expect(view?.messages).toEqual([])
    expect(view?.hasOlderMessages).toBe(true)
    expect(saveOlder.mock.calls.length).toBeLessThan(50)
  })

  it('has nothing to show for a room it does not know', async () => {
    const chatRepository = new InMemoryChatRepository({})

    expect(
      await makeFetchChatView({ ...chatPorts(chatRepository) })('!x')
    ).toBe(null)
  })

  it('hides the history the user deleted', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: {
        '!a': [
          aMessage({ id: '$old', sentAt: 10 }),
          aMessage({ id: '$new', sentAt: 30 })
        ]
      }
    })
    await chatRepository.saveDeletedChat('!a', 20)

    const view = await makeFetchChatView({ ...chatPorts(chatRepository) })('!a')

    expect(view?.messages.map(message => message.id)).toEqual(['$new'])
    expect(view?.deletedBefore).toBe(20)
  })
})
