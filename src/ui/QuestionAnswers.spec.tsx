/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type OpenQuestion } from '@/domain/assistantQuestion'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuestionAnswers } from './QuestionAnswers'
import { ChatAppProvider } from './chatAppContext'

let mockLang = 'en'
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: mockLang })
}))

const ROOM = '!assistant:localhost'

const open = (overrides: Partial<OpenQuestion> = {}): OpenQuestion => ({
  messageId: '$question',
  closesAt: Date.now() + 60_000,
  isAnswering: false,
  failedAnswerId: null,
  ...overrides
})

function renderAnswers(question: OpenQuestion): InMemoryChatRepository {
  const chatRepository = new InMemoryChatRepository({})
  const app = createChatApp({
    chatRepository,
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <ChatAppProvider
      value={{
        app,
        accountKey: '@alice:localhost',
        userId: '@alice:localhost'
      }}
    >
      <QuestionAnswers roomId={ROOM} question={question} />
    </ChatAppProvider>
  )
  return chatRepository
}

const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })

describe('QuestionAnswers', () => {
  afterEach(() => {
    mockLang = 'en'
  })

  it('sends « yes » or « no » as a message the user types', async () => {
    const chatRepository = renderAnswers(open())

    fireEvent.click(button('assistant.answerYes'))

    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([
        { roomId: ROOM, text: 'yes', replyToId: null }
      ])
    })
  })

  it('sends « oui » or « non » when the app speaks French', async () => {
    mockLang = 'fr'
    const chatRepository = renderAnswers(open())

    fireEvent.click(button('assistant.answerNo'))

    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([{ text: 'non' }])
    })
  })

  it('waits while an answer is on its way', () => {
    renderAnswers(open({ isAnswering: true }))

    expect(button('assistant.answerYes').getAttribute('aria-disabled')).toBe(
      'true'
    )
    expect(button('assistant.answerNo').getAttribute('aria-disabled')).toBe(
      'true'
    )
  })

  it('says the answer did not go out, and sends it again', async () => {
    const chatRepository = renderAnswers(open())
    chatRepository.failSendingWith('room_not_ready')

    fireEvent.click(button('assistant.answerYes'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'assistant.answerNotSent'
    )
    // Only the retry: another answer would go as well
    expect(button('assistant.answerYes').getAttribute('aria-disabled')).toBe(
      'true'
    )
    expect(button('assistant.answerNo').getAttribute('aria-disabled')).toBe(
      'true'
    )
    chatRepository.failSendingWith(null)
    fireEvent.click(button('common.retry'))
    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([{ text: 'yes' }])
    })
    expect(screen.queryByRole('alert')).toBe(null)
  })

  it('sends again the answer the timeline kept as not sent', async () => {
    const chatRepository = renderAnswers(open({ failedAnswerId: '$failed' }))

    expect(screen.getByRole('alert').textContent).toBe(
      'assistant.answerNotSent'
    )
    expect(button('assistant.answerYes').getAttribute('aria-disabled')).toBe(
      'true'
    )
    expect(button('assistant.answerNo').getAttribute('aria-disabled')).toBe(
      'true'
    )
    fireEvent.click(button('common.retry'))

    await waitFor(() => {
      expect(chatRepository.resent).toEqual(['$failed'])
    })
    expect(chatRepository.sentMessages).toEqual([])
  })
})
