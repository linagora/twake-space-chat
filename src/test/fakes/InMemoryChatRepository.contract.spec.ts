import { describeChatRepositoryContract } from '@/application/ports/contracts/ChatRepository.contract'

import { InMemoryChatRepository } from './InMemoryChatRepository'
import { chatPorts } from './chatPorts'

const ROOM = '!room:test'

describe('InMemoryChatRepository as ChatRepository', () => {
  describeChatRepositoryContract(() => {
    const ports = chatPorts(
      new InMemoryChatRepository({ messages: { [ROOM]: [] } })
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
