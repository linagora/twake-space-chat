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
    const fetchChannelThreads = makeFetchChannelThreads({ chatRepository })

    const threads = await fetchChannelThreads('!a')

    expect(threads.map(thread => thread.threadId)).toEqual(['$new', '$old'])
  })

  it('lists nothing for a channel without thread', async () => {
    const fetchChannelThreads = makeFetchChannelThreads({
      chatRepository: new InMemoryChatRepository({})
    })

    expect(await fetchChannelThreads('!b')).toEqual([])
  })
})
