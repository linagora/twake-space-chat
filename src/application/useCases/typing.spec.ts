import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeNotifyTyping, TYPING_RESEND_MS } from './typing'

const setup = (): {
  chatRepository: InMemoryChatRepository
  notifyTyping: ReturnType<typeof makeNotifyTyping>
  advance: (ms: number) => void
} => {
  const chatRepository = new InMemoryChatRepository({})
  let time = 0
  return {
    ...chatPorts(chatRepository),
    notifyTyping: makeNotifyTyping({
      ...chatPorts(chatRepository),
      now: () => time
    }),
    advance: ms => {
      time += ms
    }
  }
}

describe('notifyTyping', () => {
  it('tells the server once while the user keeps typing, then again later', () => {
    const { chatRepository, notifyTyping, advance } = setup()

    notifyTyping('!a', true)
    advance(1000)
    notifyTyping('!a', true)
    advance(TYPING_RESEND_MS)
    notifyTyping('!a', true)

    expect(chatRepository.typingNotices).toEqual([
      { roomId: '!a', isTyping: true },
      { roomId: '!a', isTyping: true }
    ])
  })

  it('says the user stopped only after saying they typed', () => {
    const { chatRepository, notifyTyping } = setup()

    notifyTyping('!a', false)
    notifyTyping('!a', true)
    notifyTyping('!a', false)
    notifyTyping('!a', false)

    expect(chatRepository.typingNotices).toEqual([
      { roomId: '!a', isTyping: true },
      { roomId: '!a', isTyping: false }
    ])
  })

  it('counts each room apart', () => {
    const { chatRepository, notifyTyping } = setup()

    notifyTyping('!a', true)
    notifyTyping('!b', true)

    expect(chatRepository.typingNotices).toHaveLength(2)
  })
})
