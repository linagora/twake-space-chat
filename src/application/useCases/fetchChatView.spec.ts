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

const farHistory = (): InMemoryChatRepository =>
  new InMemoryChatRepository({
    infos: [INFO],
    messages: { '!a': [aMessage({ id: '$latest', sentAt: 100 })] },
    olderPages: {
      '!a': [
        [aMessage({ id: '$first', sentAt: 1 })],
        [aMessage({ id: '$far', sentAt: 2 })],
        [aMessage({ id: '$between', sentAt: 3 })],
        [aMessage({ id: '$before', sentAt: 4 })]
      ]
    }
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
      hasOlderMessages: false,
      hasNewerMessages: false
    })
  })

  it('shows the messages around a message far back, the latest below them', async () => {
    const view = await makeFetchChatView({
      ...chatPorts(farHistory())
    })('!a', '$far')

    expect(view?.messages.map(message => message.id)).toContain('$far')
    expect(view?.messages.map(message => message.id)).not.toContain('$latest')
    expect(view?.hasNewerMessages).toBe(true)
    expect(view?.hasOlderMessages).toBe(true)
  })

  it('shows the latest messages for a message it cannot find', async () => {
    const view = await makeFetchChatView({
      ...chatPorts(farHistory())
    })('!a', '$gone')

    expect(view?.messages.map(message => message.id)).toEqual(['$latest'])
    expect(view?.hasNewerMessages).toBe(false)
  })

  it('shows the latest messages when no message is asked for', async () => {
    const view = await makeFetchChatView({ ...chatPorts(farHistory()) })('!a')

    expect(view?.messages.map(message => message.id)).toEqual(['$latest'])
    expect(view?.hasNewerMessages).toBe(false)
  })

  it('reads the history back to a message when the sync window has none', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [] },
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

  it('draws no line for the account of the side service, as for the listener', async () => {
    const side = '@twake-chat-side:t'
    const chatRepository = new InMemoryChatRepository({
      infos: [INFO],
      messages: { '!a': [MESSAGE] }
    })
    chatRepository.roomEvents['!a'] = [
      {
        id: '$e1',
        at: 1,
        kind: 'invited',
        actorId: '@alice:t',
        actorName: 'Alice',
        targetId: side,
        targetName: 'Chat service'
      },
      {
        id: '$e2',
        at: 2,
        kind: 'joined',
        actorId: side,
        actorName: 'Chat service',
        targetId: side,
        targetName: 'Chat service'
      },
      {
        id: '$e3',
        at: 3,
        kind: 'invited',
        actorId: '@alice:t',
        actorName: 'Alice',
        targetId: '@carol:t',
        targetName: 'Carol'
      }
    ]

    const view = await makeFetchChatView({
      ...chatPorts(chatRepository),
      sideServiceUserId: side
    })('!a')

    expect(view?.lines).toEqual([
      expect.objectContaining({ id: '$e3', targetId: '@carol:t' })
    ])
  })
})
