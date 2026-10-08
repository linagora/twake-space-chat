/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { TomBotProvisioning } from '@/adapters/tom/TomBotProvisioning'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'
import { useIsMyAssistant } from './useMyBot'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'HERMES',
  masterKey: 'key'
}
const MY_BOT_URL = 'https://tom/_twake/v1/bots/me'
/** Past the time LiveUpdates merges a burst of changes in. */
const AFTER_BURST_MS = 200

/** What ToM answers, as much of a `Response` as the app reads (jsdom has none). */
interface Answer {
  status: number
  ok: boolean
  headers: { get: (name: string) => string | null }
  json: () => Promise<unknown>
}

function answer(status: number, body: unknown): Answer {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    json: () => Promise.resolve(body)
  }
}

/** A message of a room: each one asks whether its author is the assistant. */
function Message(): ReactElement {
  const assistant = useIsMyAssistant()
  return (
    <p data-testid="message">
      {assistant.isUser(BOT.userId) ? 'assistant' : 'person'}
    </p>
  )
}

/**
 * The room as the app shows it, refreshed by the sync: `count` messages.
 * Gives a function that shows more of them, and a burst of the sync.
 */
function renderRoom(): {
  showMessages: (count: number) => void
  sync: () => Promise<void>
} {
  const chatRepository = new InMemoryChatRepository({})
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    botProvisioning: new TomBotProvisioning('https://tom', () => 'Bearer t')
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
  })
  const room = (count: number): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@alice:localhost',
          userId: '@alice:localhost'
        }}
      >
        <LiveUpdates />
        {Array.from({ length: count }, (_, index) => (
          <Message key={index} />
        ))}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender } = render(room(1))
  return {
    showMessages: count => {
      rerender(room(count))
    },
    sync: () =>
      act(async () => {
        chatRepository.notifyChange()
        await new Promise(resolve => setTimeout(resolve, AFTER_BURST_MS))
      })
  }
}

function shownAuthors(): (string | null)[] {
  return screen.getAllByTestId('message').map(message => message.textContent)
}

describe('useIsMyAssistant', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  function askedToM(): number {
    return fetchMock.mock.calls.filter(([url]) => url === MY_BOT_URL).length
  }

  it('asks ToM for the assistant once, whatever the renders and the sync', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(200, BOT)))
    const { showMessages, sync } = renderRoom()
    await waitFor(() => {
      expect(shownAuthors()).toEqual(['assistant'])
    })

    // Messages come in, and the sync goes on
    showMessages(3)
    await sync()
    await sync()
    await sync()

    expect(shownAuthors()).toEqual(['assistant', 'assistant', 'assistant'])
    expect(askedToM()).toBe(1)
  })

  it('does not ask ToM again after it refused (422), whatever the renders and the sync', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(answer(422, { errcode: 'M_UNPROCESSABLE' }))
    )
    const { showMessages, sync } = renderRoom()
    await waitFor(() => {
      expect(askedToM()).toBe(1)
    })

    showMessages(3)
    await sync()
    await sync()
    await sync()

    expect(shownAuthors()).toEqual(['person', 'person', 'person'])
    expect(askedToM()).toBe(1)
  })
})
