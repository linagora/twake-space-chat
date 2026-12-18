import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ScheduledMessage } from '@/domain/scheduledMessage'
import { ChatAppProvider } from '@/ui/chatAppContext'
import { ToastHost } from '@/ui/toasts'

import { InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { InMemoryScheduledMessages } from './fakes/InMemoryScheduledMessages'
import { chatPorts } from './fakes/chatPorts'
import { renderWithTheme } from './renderWithTheme'

export const ROOM = '!room:localhost'
export const OTHER_ROOM = '!other:localhost'
export const NOW = Date.UTC(2026, 10, 20, 10, 0)
export const HOUR = 3_600_000

export const translate = (
  key: string,
  options?: Record<string, unknown>
): string => (options ? `${key} ${JSON.stringify(options)}` : key)

export function freezeNow(now = NOW): void {
  jest.useFakeTimers({
    now,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout'
    ]
  })
}

export const aScheduled = (
  overrides: Partial<ScheduledMessage> = {}
): Omit<ScheduledMessage, 'id'> & { id?: string } => ({
  roomId: ROOM,
  text: 'see you at nine',
  sendAt: NOW + HOUR,
  replyToId: null,
  mentions: [],
  ...overrides
})

export interface SchedulingScreen {
  server: InMemoryScheduledMessages
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
}

export function renderScheduling(
  ui: ReactElement,
  server = new InMemoryScheduledMessages()
): SchedulingScreen {
  const repository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    scheduledMessages: server,
    roomManagement: new InMemoryRoomManagement('@a:localhost'),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        {ui}
        <ToastHost />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { server, repository, analytics }
}

export const whenField = (): HTMLInputElement =>
  screen.getByLabelText(/chat\.scheduleWhen/)

export function pickMoment(value: string): void {
  fireEvent.change(whenField(), { target: { value } })
}
