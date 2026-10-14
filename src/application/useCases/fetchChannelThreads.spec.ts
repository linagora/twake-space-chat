import { type ThreadSummary } from '@/domain/thread'
import { aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { makeFetchChannelThreads } from './fetchChannelThreads'

const makeThread = (threadId: string, sentAt: number): ThreadSummary =>
  aThread({
    threadId,
    title: threadId,
    lastReply: { senderId: '@a:t', senderName: 'A', text: 'hi', sentAt }
  })

describe('fetchChannelThreads', () => {
  it('lists the threads of the channel, most recent first', async () => {
    const chatRepository = new InMemoryChatRepository({
      threads: { '!a': [makeThread('$old', 1), makeThread('$new', 2)] }
    })
    const fetchChannelThreads = makeFetchChannelThreads({
      chatRepository,
      accountPrefs: chatRepository
    })

    const threads = await fetchChannelThreads('!a')

    expect(threads.map(thread => thread.threadId)).toEqual(['$new', '$old'])
  })

  it('lists nothing for a channel without thread', async () => {
    const empty = new InMemoryChatRepository({})
    const fetchChannelThreads = makeFetchChannelThreads({
      chatRepository: empty,
      accountPrefs: empty
    })

    expect(await fetchChannelThreads('!b')).toEqual([])
  })

  it('leaves out the threads of a deleted history', async () => {
    const chatRepository = new InMemoryChatRepository({
      threads: { '!a': [makeThread('$old', 1), makeThread('$new', 5)] }
    })
    await chatRepository.saveDeletedChat('!a', 3)

    const threads = await makeFetchChannelThreads({
      chatRepository,
      accountPrefs: chatRepository
    })('!a')

    expect(threads.map(thread => thread.threadId)).toEqual(['$new'])
  })
})
