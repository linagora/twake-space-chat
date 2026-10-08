/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { ChatAppProvider } from './chatAppContext'
import { useOpenQuestion } from './useOpenQuestion'

const NOW = new Date('2026-10-08T12:00:00Z').getTime()
const MINUTE = 60_000
const CREATOR = '@creator:localhost'

/** A yes/no question of the creator, sent now, open for a minute. */
const asked = aMessage({
  id: '$question',
  senderId: CREATOR,
  text: 'Shall I send it?',
  question: { id: 'q1', expiresAt: NOW + MINUTE },
  sentAt: NOW
})

/** Says which message the buttons go under, or « none ». */
function QuestionProbe({
  messages
}: {
  messages: readonly Message[]
}): ReactElement {
  return (
    <p data-testid="open">{useOpenQuestion(messages)?.messageId ?? 'none'}</p>
  )
}

function renderRoom(messages: readonly Message[]): {
  show: (messages: readonly Message[]) => void
} {
  const app = createChatApp({
    chatRepository: new InMemoryChatRepository({}),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const queryClient = new QueryClient()
  const room = (shown: readonly Message[]): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@alice:localhost',
          userId: '@alice:localhost',
          assistantCreatorId: CREATOR
        }}
      >
        <QuestionProbe messages={shown} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender } = render(room(messages))
  return {
    show: shown => {
      rerender(room(shown))
    }
  }
}

const open = (): string | null => screen.getByTestId('open').textContent

describe('useOpenQuestion', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('takes the buttons away when the question expires', () => {
    renderRoom([asked])
    expect(open()).toBe('$question')

    act(() => {
      jest.advanceTimersByTime(MINUTE)
    })

    expect(open()).toBe('none')
  })

  it('gives none to a question that expired before it showed', () => {
    const room = renderRoom([])
    act(() => {
      jest.advanceTimersByTime(2 * MINUTE)
    })

    room.show([asked])

    expect(open()).toBe('none')
  })
})
