import { describeChatRepositoryContract } from '@/application/ports/contracts/ChatRepository.contract'

import { InMemoryChatRepository } from './InMemoryChatRepository'
import { chatPorts } from './chatPorts'

const ROOM = '!room:test'

describe('InMemoryChatRepository as ChatRepository', () => {
  describeChatRepositoryContract(() => {
    const ports = chatPorts(
      new InMemoryChatRepository({
        messages: { [ROOM]: [] },
        infos: [
          {
            roomId: ROOM,
            name: 'General',
            avatarUrl: null,
            memberCount: 1,
            description: null,
            shareAlias: null,
            notificationLevel: 'all'
          }
        ]
      })
    )
    return Promise.resolve({
      chatRepository: ports.chatRepository,
      messageSender: ports.messageSender,
      timelines: ports.timelines,
      roomId: ROOM,
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
