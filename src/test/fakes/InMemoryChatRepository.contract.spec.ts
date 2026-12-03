import { describeChatRepositoryContract } from '@/application/ports/contracts/ChatRepository.contract'

import { InMemoryChatRepository } from './InMemoryChatRepository'
import { chatPorts } from './chatPorts'

const ROOM = '!room:test'

describe('InMemoryChatRepository as ChatRepository', () => {
  describeChatRepositoryContract(() => {
    const ports = chatPorts(
      new InMemoryChatRepository({
        messages: { [ROOM]: [] },
        // The fake answers null for a room it does not know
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
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
