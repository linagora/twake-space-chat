/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { type AskedQuestion } from '@/application/ports/AssistantQuestions'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantQuestionHost } from './AssistantQuestionHost'
import { ChatAppProvider } from './chatAppContext'

// react-router is ES modules only: a stand-in with the path of the test
let mockPath = '/'
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: mockPath }),
  useNavigate: () => () => undefined
}))

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const BOT = { userId: '@bot_a:t', deviceId: 'D', masterKey: 'k' }
const ROOM = `!dm-${BOT.userId}`

const QUESTION: AskedQuestion = {
  roomId: ROOM,
  messageId: '$q',
  questionId: 'q1',
  closesAt: Date.now() + 60 * 60 * 1000,
  text: 'Shall I invite Michel?',
  title: 'Call with Michel'
}

/** The app with an assistant whose room is `ROOM`; `ask` plays the worker. */
async function renderHost(
  options: { path?: string; showText?: boolean } = {}
): Promise<{
  analytics: InMemoryAnalytics
  saveAnswer: jest.Mock
  askers: () => readonly string[]
  ask: (question: AskedQuestion | null) => void
}> {
  mockPath = options.path ?? '/'
  const analytics = new InMemoryAnalytics()
  const notifier = new InMemoryNotifier()
  notifier.preferences = {
    browser: true,
    sound: false,
    showText: options.showText ?? true
  }
  const roomManagement = new InMemoryRoomManagement()
  roomManagement.directWith.push(BOT.userId, '@creator:t')
  let emit: ((question: AskedQuestion | null) => void) | null = null
  let askedBy: readonly string[] = []
  const saveAnswer = jest.fn().mockResolvedValue({ ok: true })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    notifier,
    botProvisioning: new InMemoryBotProvisioning(BOT),
    assistantQuestions: {
      subscribeQuestions: (_room, askerIds, listener) => {
        askedBy = [...askedBy, ...askerIds]
        emit = listener
        return () => undefined
      },
      saveAnswer
    }
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@a:t',
          userId: '@a:t',
          assistantCreatorId: '@creator:t'
        }}
      >
        <AssistantQuestionHost />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await waitFor(() => {
    expect(emit).not.toBeNull()
  })
  return {
    analytics,
    saveAnswer,
    askers: () => askedBy,
    ask: question => {
      act(() => {
        emit?.(question)
      })
    }
  }
}

describe('AssistantQuestionHost', () => {
  it('shows the question as a card, with its title and text', async () => {
    const { ask, analytics } = await renderHost()

    ask(QUESTION)

    expect(await screen.findByTestId('assistant-question-card')).toBeTruthy()
    expect(screen.getByTestId('question-title').textContent).toBe(
      'Call with Michel'
    )
    expect(screen.getByTestId('question-body').textContent).toBe(
      'Shall I invite Michel?'
    )
    expect(analytics.events).toContainEqual({
      name: 'assistant_question_shown',
      roomId: ROOM
    })
  })

  it('reads the questions of the assistant and of the creator', async () => {
    const { askers } = await renderHost()

    // Each in its own direct room
    await waitFor(() => {
      expect([...new Set(askers())].sort()).toEqual(
        ['@creator:t', BOT.userId].sort()
      )
    })
  })

  it('shows the title only when the text is off', async () => {
    const { ask } = await renderHost({ showText: false })

    ask(QUESTION)

    await screen.findByTestId('assistant-question-card')
    expect(screen.queryByTestId('question-body')).toBeNull()
  })

  it('stays away from the assistant room, where the buttons are under the message', async () => {
    const { ask } = await renderHost({
      path: `/rooms/${encodeURIComponent(ROOM)}`
    })

    ask(QUESTION)

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('answers « yes » once and closes', async () => {
    const { ask, saveAnswer } = await renderHost()
    ask(QUESTION)

    fireEvent.click(await screen.findByTestId('question-card-yes'))

    await act(async () => {
      await Promise.resolve()
    })
    expect(saveAnswer).toHaveBeenCalledWith(ROOM, 'q1', 'yes')
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('closes on Escape and when the question goes away', async () => {
    const { ask, analytics } = await renderHost()
    ask(QUESTION)
    await screen.findByTestId('assistant-question-card')

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    expect(analytics.events).toContainEqual({
      name: 'assistant_question_dismissed',
      roomId: ROOM,
      input: 'keyboard'
    })
    ask({ ...QUESTION, questionId: 'q2' })
    await screen.findByTestId('assistant-question-card')
    ask(null)
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('is shown by the tab that holds the lock only', async () => {
    const holders: string[] = []
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        // This tab is second in line: the lock is never given to it
        request: (name: string) => {
          holders.push(name)
          return new Promise<void>(() => undefined)
        }
      }
    })
    const { ask } = await renderHost()

    ask(QUESTION)
    await act(async () => {
      await Promise.resolve()
    })

    expect(holders).toEqual(['twake-chat.question:q1'])
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    Reflect.deleteProperty(navigator, 'locks')
  })

  it('closes when another tab answered or dismissed it', async () => {
    const channels: { listener: (event: MessageEvent) => void }[] = []
    class FakeChannel {
      constructor() {
        channels.push(this)
      }
      listener: (event: MessageEvent) => void = () => undefined
      addEventListener = (
        _: string,
        listener: (event: MessageEvent) => void
      ): void => {
        this.listener = listener
      }
      removeEventListener = (): void => undefined
      postMessage = (): void => undefined
      close = (): void => undefined
    }
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: FakeChannel
    })
    const { ask } = await renderHost()
    ask(QUESTION)
    await screen.findByTestId('assistant-question-card')

    act(() => {
      channels[0]?.listener({
        data: { type: 'answered', id: 'q1' }
      } as MessageEvent)
    })

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    Reflect.deleteProperty(globalThis, 'BroadcastChannel')
  })
})
