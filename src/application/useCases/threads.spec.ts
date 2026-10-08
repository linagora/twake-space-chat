import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { type Message } from '@/domain/message'

import {
  makeFetchThreadMessages,
  makeFetchThreadFollow,
  makeFetchThreadResolution,
  makeReplyInThread,
  makeSaveThreadPref,
  makeSaveThreadResolved,
  makeTrackThreadOpened
} from './threads'

const makeMessage = (id: string, text: string): Message => ({
  id,
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text,
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent'
})

describe('threads', () => {
  it('reads the root then the replies of a thread', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.seedThread('$root', [
      makeMessage('$root', 'Release plan'),
      makeMessage('$r1', 'Looks good')
    ])

    const messages = await makeFetchThreadMessages({ chatRepository })(
      '!a',
      '$root'
    )

    expect(messages?.map(message => message.text)).toEqual([
      'Release plan',
      'Looks good'
    ])
  })

  it('replies in the thread with the trimmed text, and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    const result = await makeReplyInThread({ chatRepository, analytics })(
      '!a',
      '$root',
      '  shipping Friday  ',
      { input: 'keyboard' }
    )

    expect(result).toEqual({ ok: true })
    expect(chatRepository.threadReplies).toEqual([
      {
        roomId: '!a',
        threadId: '$root',
        text: 'shipping Friday',
        mentions: [],
        command: null,
        isEmote: false
      }
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'thread_reply_sent',
      'thread_reply_succeeded'
    ])
  })

  it('refuses an empty reply', async () => {
    const chatRepository = new InMemoryChatRepository({})

    const result = await makeReplyInThread({
      chatRepository,
      analytics: new InMemoryAnalytics()
    })('!a', '$root', '   ', { input: 'keyboard' })

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(chatRepository.threadReplies).toEqual([])
  })

  it('tracks the opening of a thread', () => {
    const analytics = new InMemoryAnalytics()

    makeTrackThreadOpened({ analytics })('!a', 'pointer')

    expect(analytics.events).toEqual([
      { name: 'thread_opened', roomId: '!a', input: 'pointer' }
    ])
  })

  it('marks a thread resolved, then open again, and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const save = makeSaveThreadResolved({ chatRepository, analytics })
    const fetch = makeFetchThreadResolution({ chatRepository })

    await save('!a', '$root', true, 'pointer')
    expect((await fetch('!a', '$root')).isResolved).toBe(true)
    await save('!a', '$root', false, 'pointer')
    expect((await fetch('!a', '$root')).isResolved).toBe(false)

    expect(analytics.events.map(event => event.name)).toEqual([
      'thread_resolved_changed',
      'thread_resolved_changed'
    ])
  })

  it('follows then mutes a thread, and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const save = makeSaveThreadPref({ chatRepository, analytics })
    const fetch = makeFetchThreadFollow({ chatRepository })

    expect(await fetch('!a', '$root')).toEqual({
      isFollowing: false,
      isMuted: false
    })
    await save('!a', '$root', 'follow', 'pointer')
    expect((await fetch('!a', '$root')).isFollowing).toBe(true)
    await save('!a', '$root', 'mute', 'pointer')
    expect(await fetch('!a', '$root')).toEqual({
      isFollowing: true,
      isMuted: true
    })
    expect(analytics.events.map(event => event.name)).toEqual([
      'thread_follow_changed',
      'thread_follow_changed'
    ])
  })
})
