/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type OpenQuestion } from '@/domain/assistantQuestion'
import { STORAGE_KEYS } from '@/domain/extensions'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuestionAnswers } from './QuestionAnswers'
import { ChatAppProvider } from './chatAppContext'

let mockLang = 'en'

beforeEach(() => {
  // The marks of the answers given, shared by the tabs
  localStorage.clear()
})
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: mockLang })
}))

const ROOM = '!assistant:localhost'

const QUESTION: OpenQuestion = {
  messageId: '$question',
  questionId: 'q-1',
  closesAt: Date.now() + 60_000,
  text: 'Shall I send it?',
  sentAt: 1
}

/** The question of the room, that its assistant may ask anew. */
function Asked({ first }: { first: OpenQuestion }): ReactElement {
  const [question, setQuestion] = useState(first)
  return (
    <>
      <QuestionAnswers roomId={ROOM} question={question} />
      <button
        type="button"
        onClick={() => {
          setQuestion({ ...first, questionId: 'q-2' })
        }}
      >
        Ask again
      </button>
    </>
  )
}

function renderAnswers(question: OpenQuestion = QUESTION): {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
} {
  const chatRepository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <ChatAppProvider
      value={{
        app,
        accountKey: '@alice:localhost',
        userId: '@alice:localhost'
      }}
    >
      <Asked first={question} />
    </ChatAppProvider>
  )
  return { chatRepository, analytics }
}

const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })

/** Yes, then No: whether each waits and takes no press. */
const waiting = (): boolean[] =>
  ['assistant.answerYes', 'assistant.answerNo'].map(
    name => button(name).getAttribute('aria-disabled') === 'true'
  )

describe('QuestionAnswers', () => {
  afterEach(() => {
    mockLang = 'en'
  })

  it('sends « yes » or « no » as a message the user types', async () => {
    const { chatRepository, analytics } = renderAnswers()

    fireEvent.click(button('assistant.answerYes'))

    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([
        { roomId: ROOM, text: 'yes', replyToId: null }
      ])
    })
    // Sent first as the message the user would type, with the pointer
    expect(analytics.events[0]).toEqual({
      name: 'message_sent',
      roomId: ROOM,
      input: 'pointer',
      isReply: false,
      mentionCount: 0,
      isBotCommand: false
    })
  })

  it('sends « oui » or « non » when the app speaks French', async () => {
    mockLang = 'fr'
    const { chatRepository } = renderAnswers()

    fireEvent.click(button('assistant.answerNo'))

    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([{ text: 'non' }])
    })
  })

  it('waits once the answer is sent, until it closes the question', async () => {
    const { chatRepository } = renderAnswers()

    fireEvent.click(button('assistant.answerYes'))

    expect(waiting()).toEqual([true, true])
    await waitFor(() => {
      expect(chatRepository.sentMessages).toHaveLength(1)
    })
    expect(waiting()).toEqual([true, true])
    expect(screen.queryByRole('alert')).toBe(null)
  })

  it('says the answer did not go out, and sends it anew', async () => {
    const { chatRepository } = renderAnswers()
    chatRepository.failSendingWith('room_not_ready')

    fireEvent.click(button('assistant.answerYes'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'assistant.answerNotSent'
    )
    // Only the retry: another answer would go as well
    expect(waiting()).toEqual([true, true])
    chatRepository.failSendingWith(null)
    fireEvent.click(button('common.retry'))
    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([{ text: 'yes' }])
    })
    expect(screen.queryByRole('alert')).toBe(null)
  })

  it('sends again the message the timeline kept, not a second answer', async () => {
    const { chatRepository, analytics } = renderAnswers()
    chatRepository.failSendingWith('request_failed', '~unsent')
    fireEvent.click(button('assistant.answerNo'))
    await screen.findByRole('alert')
    chatRepository.failSendingWith(null)

    fireEvent.click(button('common.retry'))

    await waitFor(() => {
      expect(chatRepository.resent).toEqual(['~unsent'])
    })
    expect(chatRepository.sentMessages).toEqual([])
    expect(screen.queryByRole('alert')).toBe(null)
    expect(analytics.events).toContainEqual({
      name: 'message_retried',
      roomId: ROOM,
      input: 'pointer'
    })
  })

  it('frees the buttons once the kept message left the timeline', async () => {
    const { chatRepository } = renderAnswers()
    chatRepository.failSendingWith('request_failed', '~unsent')
    fireEvent.click(button('assistant.answerYes'))
    await screen.findByRole('alert')
    // Dropped, or sent again, from its own line in the timeline
    chatRepository.failSendingWith('room_not_found')

    fireEvent.click(button('common.retry'))

    await waitFor(() => {
      expect(waiting()).toEqual([false, false])
    })
    expect(screen.queryByRole('alert')).toBe(null)
  })

  it('starts free for another question', async () => {
    const { chatRepository } = renderAnswers()
    chatRepository.failSendingWith('room_not_ready')
    fireEvent.click(button('assistant.answerYes'))
    await screen.findByRole('alert')

    fireEvent.click(button('Ask again'))

    expect(screen.queryByRole('alert')).toBe(null)
    expect(waiting()).toEqual([false, false])
  })

  /*
   * Need of 2026-12-03 (docs/assistant-analytics-plan.md, gap 1 and C2): an
   * answer by the buttons under the message counts as an answer, as the one of
   * the card does: once, and only when it really went out.
   */
  describe('the answer as an event', () => {
    const answered = (analytics: InMemoryAnalytics): object[] =>
      analytics.events.filter(
        event => event.name === 'assistant_question_answered'
      )

    it('counts the answer sent, with where it was given', async () => {
      const { chatRepository, analytics } = renderAnswers()

      fireEvent.click(button('assistant.answerNo'))

      await waitFor(() => {
        expect(chatRepository.sentMessages).toHaveLength(1)
      })
      expect(answered(analytics)).toEqual([
        {
          name: 'assistant_question_answered',
          roomId: ROOM,
          answer: 'no',
          input: 'pointer',
          surface: 'inline',
          kind: 'other'
        }
      ])
    })

    it('tells a question about a meeting', async () => {
      const { chatRepository, analytics } = renderAnswers({
        ...QUESTION,
        meeting: {
          withIds: ['@bob:localhost'],
          startTs: Date.now() + 3_600_000,
          endTs: Date.now() + 7_200_000
        }
      })

      fireEvent.click(button('assistant.answerYes'))

      await waitFor(() => {
        expect(chatRepository.sentMessages).toHaveLength(1)
      })
      expect(answered(analytics)).toMatchObject([
        { answer: 'yes', surface: 'inline', kind: 'meeting' }
      ])
    })

    it('counts nothing when the answer did not go out', async () => {
      const { chatRepository, analytics } = renderAnswers()
      chatRepository.failSendingWith('room_not_ready')

      fireEvent.click(button('assistant.answerYes'))
      await screen.findByRole('alert')

      expect(answered(analytics)).toEqual([])
    })

    it('counts nothing when another tab already answered', async () => {
      const { chatRepository, analytics } = renderAnswers()
      localStorage.setItem(
        `${STORAGE_KEYS.answered}@alice:localhost|q-1`,
        String(Date.now() + 60_000)
      )

      fireEvent.click(button('assistant.answerYes'))
      await act(async () => {
        await Promise.resolve()
      })

      expect(chatRepository.sentMessages).toEqual([])
      expect(answered(analytics)).toEqual([])
    })

    it('counts once an answer that failed, then went out on retry', async () => {
      const { chatRepository, analytics } = renderAnswers()
      chatRepository.failSendingWith('room_not_ready')
      fireEvent.click(button('assistant.answerYes'))
      await screen.findByRole('alert')
      chatRepository.failSendingWith(null)

      fireEvent.click(button('common.retry'))

      await waitFor(() => {
        expect(chatRepository.sentMessages).toHaveLength(1)
      })
      expect(answered(analytics)).toMatchObject([
        { answer: 'yes', surface: 'inline' }
      ])
      expect(answered(analytics)).toHaveLength(1)
    })

    it('counts once an answer whose kept message went again', async () => {
      const { chatRepository, analytics } = renderAnswers()
      chatRepository.failSendingWith('request_failed', '~unsent')
      fireEvent.click(button('assistant.answerNo'))
      await screen.findByRole('alert')
      chatRepository.failSendingWith(null)

      fireEvent.click(button('common.retry'))

      await waitFor(() => {
        expect(chatRepository.resent).toEqual(['~unsent'])
      })
      expect(answered(analytics)).toMatchObject([
        { answer: 'no', surface: 'inline' }
      ])
      expect(answered(analytics)).toHaveLength(1)
    })
  })
})
