/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedView } from './PinnedView'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

describe('PinnedView', () => {
  it('has the bar of the side pane, with its back arrow and title', () => {
    const app = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <PinnedView
            roomId="!r"
            onBack={() => undefined}
            onShown={() => undefined}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    )

    const bar = within(screen.getByTestId('pane-header'))
    expect(bar.getByTestId('pinned-view-back')).toBeTruthy()
    expect(bar.getByRole('heading', { level: 1 }).textContent).toBe(
      'chat.pinnedAll'
    )
  })
})
