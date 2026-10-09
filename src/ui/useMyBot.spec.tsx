/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  type RenderHookResult
} from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { TomBotProvisioning } from '@/adapters/tom/TomBotProvisioning'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'
import {
  useActivateMyAssistant,
  useIsMyAssistant,
  useMyAssistantRoomId,
  useMyBotAnswer,
  useOpenMyAssistant
} from './useMyBot'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'HERMES',
  masterKey: 'key'
}
const MY_BOT_URL = 'https://tom/_twake/v1/bots/me'
/** The direct room InMemoryRoomManagement makes with the bot. */
const ROOM_OF_THE_BOT = `!dm-${BOT.userId}`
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

/** A burst of the sync: `chatRepository` changed, the screens refetch. */
function syncOf(chatRepository: InMemoryChatRepository): Promise<void> {
  return act(async () => {
    chatRepository.notifyChange()
    await new Promise(resolve => setTimeout(resolve, AFTER_BURST_MS))
  })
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
    sync: () => syncOf(chatRepository)
  }
}

function shownAuthors(): (string | null)[] {
  return screen.getAllByTestId('message').map(message => message.textContent)
}

/**
 * The hooks of a screen, in the app with ToM and in-memory Matrix. With
 * `chatRepository`, the live updates refresh them at its changes, as the
 * sync does.
 */
function renderWithApp<T>(
  hooks: () => T,
  {
    roomManagement = new InMemoryRoomManagement(),
    chatRepository
  }: {
    roomManagement?: InMemoryRoomManagement
    chatRepository?: InMemoryChatRepository
  } = {}
): RenderHookResult<T, unknown> {
  const app = createChatApp({
    ...chatPorts(chatRepository ?? new InMemoryChatRepository({})),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    botProvisioning: new TomBotProvisioning('https://tom', () => 'Bearer t')
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
  })
  return renderHook(hooks, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <ChatAppProvider
          value={{
            app,
            accountKey: '@alice:localhost',
            userId: '@alice:localhost'
          }}
        >
          {chatRepository ? <LiveUpdates /> : null}
          {children}
        </ChatAppProvider>
      </QueryClientProvider>
    )
  })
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

describe('the activation of the assistant', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  /**
   * ToM, answering its reads with `reads` and its creations with `creations`
   * in turn, the last one again and again.
   */
  function tomAnswering(reads: Answer[], creations: Answer[] = []): void {
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      // The home room of the bot
      if (url !== MY_BOT_URL) return Promise.resolve(answer(204, null))
      const answers = init.method === 'POST' ? creations : reads
      return Promise.resolve(answers.length > 1 ? answers.shift() : answers[0])
    })
  }

  /** The requests of the app for the assistant, in order. */
  function askedToM(): (string | undefined)[] {
    return (fetchMock.mock.calls as [string, RequestInit][])
      .filter(([url]) => url === MY_BOT_URL)
      .map(([, init]) => init.method)
  }

  it('reads the assistant of a user who has none, and never creates it', async () => {
    tomAnswering([answer(404, { errcode: 'M_BOT_NOT_FOUND' })])

    const { result } = renderWithApp(() => useMyBotAnswer())

    await waitFor(() => {
      expect(result.current).toBe('not_activated')
    })
    expect(askedToM()).toEqual(['GET'])
  })

  it('creates the assistant on request, opens its room, and has it from then on', async () => {
    tomAnswering(
      [answer(404, { errcode: 'M_BOT_NOT_FOUND' })],
      [answer(200, BOT)]
    )
    const onOpened = jest.fn()
    const { result } = renderWithApp(() => ({
      answer: useMyBotAnswer(),
      activation: useActivateMyAssistant(onOpened)
    }))
    await waitFor(() => {
      expect(result.current.answer).toBe('not_activated')
    })

    act(() => {
      result.current.activation.mutate()
    })

    await waitFor(() => {
      expect(result.current.answer).toEqual(BOT)
    })
    expect(onOpened).toHaveBeenCalledWith(ROOM_OF_THE_BOT)
    // The bot ToM created comes back without another request
    expect(askedToM()).toEqual(['GET', 'POST'])
  })

  it('still offers the activation after a failure, which the user tries again', async () => {
    tomAnswering(
      [answer(404, { errcode: 'M_BOT_NOT_FOUND' })],
      [answer(500, {}), answer(200, BOT)]
    )
    const onOpened = jest.fn()
    const { result } = renderWithApp(() => ({
      answer: useMyBotAnswer(),
      activation: useActivateMyAssistant(onOpened)
    }))
    await waitFor(() => {
      expect(result.current.answer).toBe('not_activated')
    })

    act(() => {
      result.current.activation.mutate()
    })
    await waitFor(() => {
      expect(result.current.activation.isError).toBe(true)
    })
    expect(result.current.answer).toBe('not_activated')
    expect(onOpened).not.toHaveBeenCalled()

    act(() => {
      result.current.activation.mutate()
    })
    await waitFor(() => {
      expect(result.current.answer).toEqual(BOT)
    })
    expect(onOpened).toHaveBeenCalledWith(ROOM_OF_THE_BOT)
  })

  it('offers the recovery instead when ToM has the assistant already, its identity lost', async () => {
    const recovery = answer(422, { errcode: 'M_BOT_RECOVERY_NEEDED' })
    tomAnswering(
      [answer(404, { errcode: 'M_BOT_NOT_FOUND' }), recovery],
      [recovery]
    )
    const { result } = renderWithApp(() => ({
      answer: useMyBotAnswer(),
      activation: useActivateMyAssistant(() => undefined)
    }))
    await waitFor(() => {
      expect(result.current.answer).toBe('not_activated')
    })

    act(() => {
      result.current.activation.mutate()
    })

    await waitFor(() => {
      expect(result.current.answer).toBe('recovery_needed')
    })
  })

  it('opens the room of the assistant ToM still has', async () => {
    tomAnswering([answer(200, BOT)])
    const onOpened = jest.fn()
    const { result } = renderWithApp(() => ({
      answer: useMyBotAnswer(),
      opening: useOpenMyAssistant(onOpened),
      roomId: useMyAssistantRoomId()
    }))
    await waitFor(() => {
      expect(result.current.answer).toEqual(BOT)
    })

    act(() => {
      result.current.opening.mutate()
    })

    await waitFor(() => {
      expect(onOpened).toHaveBeenCalledWith(ROOM_OF_THE_BOT)
    })
    expect(result.current.roomId).toBe(ROOM_OF_THE_BOT)
  })

  it('offers the activation instead of a room with an assistant ToM no longer has', async () => {
    // ToM gave the bot before its owner deleted it (/delete)
    tomAnswering([
      answer(200, BOT),
      answer(404, { errcode: 'M_BOT_NOT_FOUND' })
    ])
    const roomManagement = new InMemoryRoomManagement()
    const onOpened = jest.fn()
    const { result } = renderWithApp(
      () => ({
        answer: useMyBotAnswer(),
        opening: useOpenMyAssistant(onOpened)
      }),
      { roomManagement }
    )
    await waitFor(() => {
      expect(result.current.answer).toEqual(BOT)
    })

    act(() => {
      result.current.opening.mutate()
    })

    await waitFor(() => {
      expect(result.current.answer).toBe('not_activated')
    })
    expect(onOpened).not.toHaveBeenCalled()
    expect(roomManagement.directWith).toEqual([])
  })

  it('offers the activation again once the assistant left its room, with no reload', async () => {
    // ToM gives the bot until its owner deletes it (/delete): the bot
    // leaves its room, then ToM has none
    tomAnswering([
      answer(200, BOT),
      answer(404, { errcode: 'M_BOT_NOT_FOUND' })
    ])
    const chatRepository = new InMemoryChatRepository({})
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.directWith.push(BOT.userId)
    const { result } = renderWithApp(
      () => ({ answer: useMyBotAnswer(), roomId: useMyAssistantRoomId() }),
      { roomManagement, chatRepository }
    )
    await waitFor(() => {
      expect(result.current.roomId).toBe(ROOM_OF_THE_BOT)
    })

    roomManagement.directMemberLeaves(BOT.userId)
    await syncOf(chatRepository)

    await waitFor(() => {
      expect(result.current.answer).toBe('not_activated')
    })
    expect(askedToM()).toEqual(['GET', 'GET'])
  })
})
