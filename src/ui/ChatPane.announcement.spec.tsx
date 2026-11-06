/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'
import { chatKeys } from './queries'

// The whole pane, its composer included: what a screen reader is told of
// the conversation. react-router is ES modules only
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE' }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!room:t'

/** The room open, its messages served by the fake; `serve` plays a sync. */
async function openRoom(first: readonly Message[]): Promise<{
  serve: (messages: readonly Message[]) => Promise<void>
}> {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    infos: [
      {
        roomId: ROOM,
        name: 'General',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: first }
  })
  let served = first
  jest
    .spyOn(repository, 'fetchRoomMessages')
    .mockImplementation(() => Promise.resolve(served))
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const queryClient = new QueryClient()
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <ChatAppProvider value={{ app, accountKey: '@me:t', userId: '@me:t' }}>
        <ChatPane
          roomId={ROOM}
          isInfoOpen={false}
          onToggleInfo={() => undefined}
          onSearch={() => undefined}
          onOpenThread={() => undefined}
          onOpenProfile={() => undefined}
          mentionInsertion={null}
          focusEventId={null}
          isListFolded={false}
          onToggleList={() => undefined}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByRole('log', { name: 'chat.timeline' })
  return {
    serve: async messages => {
      served = messages
      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: chatKeys.chatView('@me:t', ROOM)
        })
        // The query tells the screen on the next task
        await new Promise(resolve => {
          setTimeout(resolve, 0)
        })
      })
    }
  }
}

/** What a screen reader is told of the conversation. */
const said = (): string => {
  const timeline = screen.getByRole('log', { name: 'chat.timeline' })
  return within(timeline).getByRole('status').textContent
}

describe('ChatPane announcement', () => {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
  })
  beforeEach(() => {
    // A touch screen: the composer leaves the focus alone
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })

  it('says a new message of someone else, never the room as it opens, an own message or older ones', async () => {
    const opening = aMessage({ id: '$1', senderName: 'Bob', text: 'earlier' })
    const { serve } = await openRoom([opening])
    await screen.findByText('earlier')
    expect(said()).toBe('')

    const hello = aMessage({ id: '$2', senderName: 'Bob', text: 'hello' })
    await serve([opening, hello])
    await waitFor(() => {
      expect(said()).toBe('Bob: hello')
    })

    // A reaction on it: the same last message, not said again or changed
    await serve([opening, { ...hello, isEdited: false, reactions: [] }])
    expect(said()).toBe('Bob: hello')

    // A page of older messages comes before it
    await serve([aMessage({ id: '$0', text: 'old' }), opening, hello])
    expect(said()).toBe('Bob: hello')

    // The user's own message is not said
    const mine = aMessage({ id: '$3', isOwn: true, text: 'mine' })
    await serve([opening, hello, mine])
    expect(said()).toBe('Bob: hello')

    const again = aMessage({ id: '$4', senderName: 'Ann', text: 'again' })
    await serve([opening, hello, mine, again])
    await waitFor(() => {
      expect(said()).toBe('Ann: again')
    })
  })
})
