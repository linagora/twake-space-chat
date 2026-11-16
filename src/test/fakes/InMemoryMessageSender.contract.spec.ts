import { describeMessageSenderContract } from '@/application/ports/contracts/MessageSender.contract'

import { InMemoryChatRepository } from './InMemoryChatRepository'
import { chatPorts } from './chatPorts'

const ROOM = '!room:test'

describe('InMemoryChatRepository as MessageSender', () => {
  describeMessageSenderContract(() => {
    const ports = chatPorts(
      new InMemoryChatRepository({ messages: { [ROOM]: [] } })
    )
    return Promise.resolve({
      messageSender: ports.messageSender,
      timelines: ports.timelines,
      chatRepository: ports.chatRepository,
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
