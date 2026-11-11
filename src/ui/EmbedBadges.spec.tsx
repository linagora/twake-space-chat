/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { connectTwakeSpace, getTwakeSpace } from '@/app/twakeSpace'
import { type RoomReadState } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { EmbedBadges } from './EmbedBadges'
import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'

const SPACE = 'https://space.twake.test'

const room = (id: string, options: Partial<Room> = {}): Room =>
  aRoom({ id, name: id, ...options })

const unread = (roomId: string, count: number): RoomReadState => ({
  roomId,
  main: { unreadCount: count, mentionCount: 0, latestEventId: '$last' },
  threads: []
})

const ROOMS = [
  room('!design', { isSpace: true }),
  room('!logo', { parentSpaceIds: ['!design'] }),
  room('!ops', { isSpace: true }),
  room('!dm', { kind: 'direct' })
]

const ACCOUNT = '@alice:localhost'

/** Renders the badges, and tells how many times their counts were read. */
function renderBadges(chatRepository: InMemoryChatRepository): () => number {
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
  })
  render(
    <QueryClientProvider client={queryClient}>
      <ChatAppProvider
        value={{
          app,
          accountKey: ACCOUNT,
          userId: ACCOUNT
        }}
      >
        <LiveUpdates />
        <EmbedBadges />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return () =>
    queryClient.getQueryState(['space-badges', ACCOUNT])?.dataUpdateCount ?? 0
}

/** Waits for the counts to be read again after `change`. */
async function readAgain(
  reads: () => number,
  change: () => Promise<unknown>
): Promise<void> {
  const before = reads()
  await act(change)
  await waitFor(() => {
    expect(reads()).toBeGreaterThan(before)
  })
}

describe('the badges of Chat in Twake Space', () => {
  const realParent = window.parent
  let parent: Window
  let post: jest.SpyInstance

  /** What reached Twake Space, apart from asking for its greeting. */
  const sent = (): unknown[] =>
    (post.mock.calls as [{ type: string }, string][])
      .filter(([message]) => message.type === 'twake-embed:badges')
      .map(([message, target]) => {
        expect(target).toBe(SPACE)
        return message
      })

  const greet = (): void => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: SPACE,
        source: parent,
        data: { type: 'twake-embed:hello' }
      })
    )
  }

  beforeEach(() => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    if (!frame.contentWindow) throw new Error('no window')
    parent = frame.contentWindow
    post = jest.spyOn(parent, 'postMessage').mockImplementation(() => undefined)
    Object.defineProperty(window, 'parent', {
      value: parent,
      configurable: true
    })
    window.history.replaceState(null, '', '/embed/rooms/!design')
  })

  afterEach(() => {
    getTwakeSpace()?.disconnect()
    Object.defineProperty(window, 'parent', {
      value: realParent,
      configurable: true
    })
    connectTwakeSpace()
    document.body.innerHTML = ''
  })
  // The tests below connect with the Twake Space the frame answers
  const connect = (): ReturnType<typeof connectTwakeSpace> =>
    connectTwakeSpace([SPACE])

  it('sends the unread messages of every space, once Twake Space greets the frame', async () => {
    connect()
    const reads = renderBadges(
      new InMemoryChatRepository({
        rooms: ROOMS,
        readStates: [unread('!design', 3), unread('!logo', 4), unread('!dm', 7)]
      })
    )
    await waitFor(() => {
      expect(reads()).toBe(1)
    })
    expect(sent()).toEqual([])

    act(greet)

    await waitFor(() => {
      expect(sent()).toEqual([
        {
          type: 'twake-embed:badges',
          badges: [{ resourceId: '!design', count: 3 }]
        }
      ])
    })
  })

  it('sends again only when a count changes', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: ROOMS,
      readStates: [unread('!design', 3), unread('!dm', 7)]
    })
    connect()
    act(greet)
    const reads = renderBadges(chatRepository)
    await waitFor(() => {
      expect(sent()).toHaveLength(1)
    })

    await readAgain(reads, () =>
      chatRepository.saveReadReceipts('!design', [
        { threadId: 'main', eventId: '$last' }
      ])
    )
    expect(sent()).toHaveLength(2)
    expect(sent()[1]).toEqual({
      type: 'twake-embed:badges',
      badges: []
    })

    // Reading a direct room changes the list, not the counts: nothing sent
    await readAgain(reads, () =>
      chatRepository.saveReadReceipts('!dm', [
        { threadId: 'main', eventId: '$last' }
      ])
    )
    expect(sent()).toHaveLength(2)
  })

  it('sends nothing from the list of the last session, before the first sync', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: ROOMS,
      readStates: [unread('!design', 3)]
    })
    chatRepository.syncState = 'initial'
    connect()
    act(greet)
    const reads = renderBadges(chatRepository)

    await waitFor(() => {
      expect(reads()).toBe(1)
    })
    expect(sent()).toEqual([])
  })

  it('counts from the list read once the first sync is done', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: ROOMS,
      readStates: [unread('!design', 3)]
    })
    chatRepository.syncState = 'initial'
    connect()
    act(greet)
    const reads = renderBadges(chatRepository)
    await waitFor(() => {
      expect(reads()).toBe(1)
    })

    // The list answers after the state of the sync, as a slow read state does
    const readState = chatRepository.fetchRoomReadState.bind(chatRepository)
    jest
      .spyOn(chatRepository, 'fetchRoomReadState')
      .mockImplementation(async roomId => {
        await new Promise(resolve => setTimeout(resolve, 100))
        return readState(roomId)
      })
    // The first sync brings the room read elsewhere
    await readAgain(reads, async () => {
      chatRepository.syncState = 'ready'
      await chatRepository.saveReadReceipts('!design', [
        { threadId: 'main', eventId: '$last' }
      ])
    })

    expect(sent()).toEqual([
      {
        type: 'twake-embed:badges',
        badges: []
      }
    ])
  })

  it('sends nothing outside Twake Space', async () => {
    Object.defineProperty(window, 'parent', {
      value: window,
      configurable: true
    })
    connectTwakeSpace()
    expect(getTwakeSpace()).toBeNull()
    const reads = renderBadges(
      new InMemoryChatRepository({
        rooms: ROOMS,
        readStates: [unread('!design', 3)]
      })
    )

    await act(async () => {
      await Promise.resolve()
    })
    // Nobody takes them: they are not even counted
    expect(reads()).toBe(0)
    expect(sent()).toEqual([])
  })
})
