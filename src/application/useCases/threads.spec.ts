import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Message } from '@/domain/message'
import { type ThreadReadState } from '@/domain/readState'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchThreadMessages,
  makeFetchThreadFollow,
  makeFetchThreadResolution,
  makeFetchUnreadThread,
  makeReplyInThread,
  makeSaveThreadPref,
  makeSaveThreadResolved,
  makeTrackThreadOpened
} from './threads'

const makeMessage = (id: string, text: string): Message =>
  aMessage({ id, text })

describe('threads', () => {
  it('reads the root then the replies of a thread', async () => {
    const chatRepository = new InMemoryChatRepository({})
    chatRepository.seedThread('$root', [
      makeMessage('$root', 'Release plan'),
      makeMessage('$r1', 'Looks good')
    ])

    const messages = await makeFetchThreadMessages({
      ...chatPorts(chatRepository)
    })('!a', '$root')

    expect(messages?.map(message => message.text)).toEqual([
      'Release plan',
      'Looks good'
    ])
  })

  it('replies in the thread with the trimmed text, and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    const result = await makeReplyInThread({
      ...chatPorts(chatRepository),
      analytics
    })('!a', '$root', '  shipping Friday  ', { input: 'keyboard' })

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
      ...chatPorts(chatRepository),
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
    const save = makeSaveThreadResolved({
      ...chatPorts(chatRepository),
      analytics
    })
    const fetch = makeFetchThreadResolution({ ...chatPorts(chatRepository) })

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
    const save = makeSaveThreadPref({ ...chatPorts(chatRepository), analytics })
    const fetch = makeFetchThreadFollow({ ...chatPorts(chatRepository) })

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

describe('fetchUnreadThread', () => {
  const thread = (
    threadId: string,
    unreadCount: number,
    isParticipating = true
  ): ThreadReadState => ({
    threadId,
    unreadCount,
    mentionCount: 0,
    latestEventId: null,
    isParticipating
  })
  const fetchFrom = (
    threads: ThreadReadState[]
  ): ReturnType<typeof makeFetchUnreadThread> =>
    makeFetchUnreadThread({
      roomList: {
        fetchRoomReadState: roomId =>
          Promise.resolve({
            roomId,
            main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
            threads
          })
      }
    })

  it('names a followed thread with unread replies', async () => {
    const fetch = fetchFrom([
      thread('$read', 0),
      thread('$other', 3, false),
      thread('$unread', 2)
    ])

    expect(await fetch('!room')).toBe('$unread')
  })

  it('names none when no thread keeps the room unread', async () => {
    expect(await fetchFrom([thread('$other', 3, false)])('!room')).toBeNull()
  })

  it('names none for a room not known yet', async () => {
    const fetch = makeFetchUnreadThread({
      roomList: { fetchRoomReadState: () => Promise.resolve(null) }
    })

    expect(await fetch('!room')).toBeNull()
  })
})
