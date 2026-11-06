/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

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

let mockRinging = false
jest.mock('./calls/IncomingCallBanner', () => ({
  useIsRinging: () => mockRinging
}))
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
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
  sentAt: 1,
  title: 'Call with Michel'
}

/** The app with an assistant whose room is `ROOM`; `ask` plays the worker. */
async function renderHost(
  options: {
    path?: string
    showText?: boolean
    popups?: boolean
    dismissed?: Record<string, number>
  } = {}
): Promise<{
  analytics: InMemoryAnalytics
  repository: InMemoryChatRepository
  sendMessage: jest.SpyInstance
  askers: () => readonly string[]
  ask: (...questions: AskedQuestion[]) => void
}> {
  mockPath = options.path ?? '/'
  mockRinging = false
  const analytics = new InMemoryAnalytics()
  const notifier = new InMemoryNotifier()
  notifier.preferences = {
    browser: true,
    sound: false,
    showText: options.showText ?? true
  }
  const roomManagement = new InMemoryRoomManagement()
  roomManagement.directWith.push(BOT.userId, '@creator:t')
  const listeners = new Map<string, (question: AskedQuestion | null) => void>()
  let askedBy: readonly string[] = []
  const repository = new InMemoryChatRepository({})
  repository.questionPopups = options.popups ?? null
  repository.dismissedQuestions = options.dismissed ?? {}
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    notifier,
    botProvisioning: new InMemoryBotProvisioning(BOT),
    assistantQuestions: {
      subscribeQuestions: (_room, askerIds, listener) => {
        askedBy = [...askedBy, ...askerIds]
        listeners.set(_room, listener)
        return () => undefined
      }
    }
  })
  const sendMessage = jest
    .spyOn(app.messages, 'sendMessage')
    .mockResolvedValue({ ok: true } as never)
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
    expect(listeners.size).toBe(2)
  })
  return {
    analytics,
    repository,
    sendMessage,
    askers: () => askedBy,
    // One question per room, as the worker tells them
    ask: (...questions) => {
      act(() => {
        for (const [room, listener] of listeners) {
          listener(questions.find(question => question.roomId === room) ?? null)
        }
      })
    }
  }
}

describe('AssistantQuestionHost', () => {
  it('shows nothing when the user turned the pop-up off', async () => {
    const { ask } = await renderHost({ popups: false })
    ask(QUESTION)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('shows nothing for a question closed before, and remembers a new close', async () => {
    const closed = await renderHost({ dismissed: { q1: Date.now() + 1000 } })
    closed.ask(QUESTION)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    // Control: another question shows, so the lists were loaded
    closed.ask({ ...QUESTION, questionId: 'q2' })
    expect(await screen.findByTestId('assistant-question-card')).toBeTruthy()
  })

  it('does not store a question closed with Open', async () => {
    const { ask, repository } = await renderHost()
    ask(QUESTION)
    fireEvent.click(await screen.findByTestId('question-card-open'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    expect(repository.dismissedQuestions).toEqual({})
  })

  it('stores the id of a question closed with ×', async () => {
    const { ask, repository } = await renderHost()
    ask(QUESTION)
    fireEvent.click(await screen.findByTestId('question-card-close'))
    await waitFor(() => {
      expect(repository.dismissedQuestions).toEqual({ q1: QUESTION.closesAt })
    })
  })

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

    ask({
      ...QUESTION,
      meeting: {
        roomId: '!m:t',
        withIds: ['@bob:t'],
        startTs: Date.now() + 3_600_000,
        endTs: Date.now() + 7_200_000
      }
    })

    const card = await screen.findByTestId('assistant-question-card')
    // Nothing of the question, no answer to a question the user cannot see
    expect(screen.getByTestId('question-title').textContent).toBe(
      'assistant.questionCard.generic'
    )
    expect(card.textContent).not.toContain('Michel')
    expect(screen.queryByTestId('question-body')).toBeNull()
    expect(screen.queryByTestId('question-card-yes')).toBeNull()
    expect(screen.queryByTestId('question-card-no')).toBeNull()
    expect(screen.getByTestId('question-card-open')).toBeTruthy()
    expect(screen.getByTestId('question-card-close')).toBeTruthy()
  })

  it('stays away while a call rings', async () => {
    const { ask } = await renderHost()
    mockRinging = true

    ask(QUESTION)

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('announces the front question in a live region that is always there', async () => {
    const { ask } = await renderHost()
    const region = screen.getByRole('status')
    expect(region.textContent).toBe('')

    ask(QUESTION)

    await screen.findByTestId('assistant-question-card')
    expect(screen.getByRole('status').textContent).toContain('Call with Michel')
    expect(
      screen.getByTestId('assistant-question-card').hasAttribute('aria-live')
    ).toBe(false)
  })

  it('moves the focus to the next card when the front one goes', async () => {
    const { ask } = await renderHost()
    ask(QUESTION, {
      ...QUESTION,
      roomId: '!dm-@creator:t',
      questionId: 'q9',
      title: 'Book a room'
    })
    const front = await screen.findByTestId('assistant-question-card')
    const close = within(front).getByTestId('question-card-close')
    close.focus()

    fireEvent.click(close)

    await waitFor(() => {
      expect(
        screen
          .getByTestId('assistant-question-card')
          .contains(document.activeElement)
      ).toBe(true)
    })
  })

  it('stays away from the assistant room, where the buttons are under the message', async () => {
    const { ask } = await renderHost({
      path: `/rooms/${encodeURIComponent(ROOM)}`
    })

    ask(QUESTION)

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('answers « yes » once and closes', async () => {
    const { ask, sendMessage, analytics } = await renderHost()
    ask(QUESTION)

    fireEvent.click(await screen.findByTestId('question-card-yes'))

    await act(async () => {
      await Promise.resolve()
    })
    expect(sendMessage).toHaveBeenCalledWith(ROOM, 'yes', {
      input: 'pointer'
    })
    expect(analytics.events).toContainEqual({
      name: 'assistant_question_answered',
      roomId: ROOM,
      answer: 'yes',
      input: 'pointer'
    })
    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
  })

  it('closes on Escape and when the question goes away', async () => {
    const { ask, analytics } = await renderHost()
    ask(QUESTION)
    await screen.findByTestId('assistant-question-card')

    // Not from outside the card
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByTestId('assistant-question-card')).toBeTruthy()
    fireEvent.keyDown(screen.getByTestId('question-card-open'), {
      key: 'Escape'
    })

    expect(screen.queryByTestId('assistant-question-card')).toBeNull()
    expect(analytics.events).toContainEqual({
      name: 'assistant_question_dismissed',
      roomId: ROOM,
      input: 'keyboard'
    })
    ask({ ...QUESTION, questionId: 'q2' })
    await screen.findByTestId('assistant-question-card')
    ask()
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

  describe('one tab at a time (Web Locks)', () => {
    let requested: string[] = []
    let released: string[] = []
    let visibility: DocumentVisibilityState = 'visible'
    beforeEach(() => {
      requested = []
      released = []
      visibility = 'visible'
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility
      })
      Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: {
          // The only tab: the lock is given at once, held until released
          request: (
            name: string,
            _options: unknown,
            held: () => Promise<void>
          ) => {
            requested.push(name)
            return held().then(() => {
              released.push(name)
              return undefined
            })
          }
        }
      })
    })
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'locks')
      Reflect.deleteProperty(document, 'visibilityState')
    })
    const OTHER: AskedQuestion = {
      ...QUESTION,
      roomId: '!dm-@creator:t',
      questionId: 'q9',
      title: 'Book a room'
    }

    it('asks the lock of each question once, and gives it back when it closes', async () => {
      const { ask } = await renderHost()
      ask(QUESTION)
      await screen.findByTestId('assistant-question-card')
      // The worker tells the same question again, then a second one
      ask(QUESTION)
      ask(QUESTION, OTHER)
      ask(QUESTION, OTHER)
      await screen.findByTestId('assistant-question-card-behind')
      expect(requested).toEqual([
        'twake-chat.question:q1',
        'twake-chat.question:q9'
      ])

      fireEvent.click(
        within(screen.getByTestId('assistant-question-card')).getByTestId(
          'question-card-close'
        )
      )

      await waitFor(() => {
        expect(released).toEqual(['twake-chat.question:q1'])
      })
      expect(requested).toHaveLength(2)
    })

    it('gives its questions up while hidden, and takes them back when shown again', async () => {
      const { ask } = await renderHost()
      ask(QUESTION)
      await screen.findByTestId('assistant-question-card')

      visibility = 'hidden'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(screen.queryByTestId('assistant-question-card')).toBeNull()
      await waitFor(() => {
        expect(released).toEqual(['twake-chat.question:q1'])
      })

      visibility = 'visible'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(await screen.findByTestId('assistant-question-card')).toBeTruthy()
      expect(requested).toEqual([
        'twake-chat.question:q1',
        'twake-chat.question:q1'
      ])
    })
  })

  it('counts a question shown once, however often its card is drawn again', async () => {
    const { ask, analytics } = await renderHost()
    const other: AskedQuestion = {
      ...QUESTION,
      roomId: '!dm-@creator:t',
      questionId: 'q9',
      title: 'Book a room'
    }
    ask(QUESTION)
    await screen.findByTestId('assistant-question-card')
    ask(QUESTION)
    ask(other, QUESTION)
    // The front one goes: the other comes forward, drawn again
    fireEvent.click(
      within(screen.getByTestId('assistant-question-card')).getByTestId(
        'question-card-close'
      )
    )
    await act(async () => {
      await Promise.resolve()
    })

    const shown = analytics.events.filter(
      event => event.name === 'assistant_question_shown'
    )
    expect(shown).toEqual([
      { name: 'assistant_question_shown', roomId: ROOM },
      { name: 'assistant_question_shown', roomId: '!dm-@creator:t' }
    ])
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

  it('stacks the open questions, the newest in front, and brings the next forward', async () => {
    const { ask } = await renderHost()
    const other: AskedQuestion = {
      ...QUESTION,
      roomId: '!dm-@creator:t',
      questionId: 'q9',
      title: 'Book a room'
    }

    ask(QUESTION, other)

    const front = await screen.findByTestId('assistant-question-card')
    expect(within(front).getByTestId('question-title').textContent).toBe(
      'Call with Michel'
    )
    const behind = screen.getByTestId('assistant-question-card-behind')
    expect(behind.getAttribute('aria-hidden')).toBe('true')
    expect(behind.hasAttribute('inert')).toBe(true)

    fireEvent.click(within(front).getByTestId('question-card-close'))

    const next = screen.getByTestId('assistant-question-card')
    expect(next.textContent).toContain('Book a room')
    expect(screen.queryByTestId('assistant-question-card-behind')).toBeNull()
  })
})
