/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore as mockUseSyncExternalStore } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedBar } from './PinnedBar'
import { PinnedView } from './PinnedView'
import { ChatAppProvider } from './chatAppContext'

// The banner and the pane of the pins, side by side as on a wide screen
// (ui-auditor, 2026-11-28): « Go to message » on a card of the pane shows
// that message in the banner, its counter and its segment, as a row of the
// quick menu does.

// One address shared by the banner and the pane, as the router keeps it
jest.mock('react-router', () => {
  let params = new URLSearchParams()
  const listeners = new Set<() => void>()
  type Next =
    | Record<string, string>
    | URLSearchParams
    | ((previous: URLSearchParams) => Record<string, string> | URLSearchParams)
  const set = (next: Next): void => {
    params = new URLSearchParams(
      typeof next === 'function' ? next(params) : next
    )
    listeners.forEach(listener => {
      listener()
    })
  }
  return {
    useSearchParams: () => [
      mockUseSyncExternalStore(
        listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        () => params
      ),
      set
    ]
  }
})

const pin = (word: string): Message =>
  aMessage({ id: `$${word}`, senderName: 'Bob', text: `Pin ${word}` })
/** The order of the banner, « 1/5 » to « 5/5 ». */
const FIVE = ['one', 'two', 'three', 'four', 'five'].map(pin)

function renderBannerAndPane(): void {
  const repository = new InMemoryChatRepository({ messages: { '!r': FIVE } })
  // The fake keeps the last pinned last and serves it first
  repository.pinnedIds.set('!r', FIVE.map(message => message.id).toReversed())
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <PinnedBar roomId="!r" onShowAll={() => undefined} />
          <PinnedView
            roomId="!r"
            onBack={() => undefined}
            onShown={() => undefined}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('the pinned banner beside the pane of the pins', () => {
  it('shows the message of « Go to message » of a card: its text, its counter, its segment', async () => {
    renderBannerAndPane()

    const banner = await screen.findByTestId('pinned-banner')
    const cards = await screen.findAllByTestId('pinned-view-item')
    const third = cards.find(card => card.textContent.includes('Pin three'))
    if (!third) throw new Error('no card « Pin three »')
    fireEvent.click(
      within(third).getByRole('button', { name: 'Go to message' })
    )

    await waitFor(() => {
      expect(within(banner).getByText('3/5', { exact: true })).toBeTruthy()
    })
    expect(banner.textContent).toContain('Pin three')
    const segments = within(banner).getAllByTestId('pinned-segment')
    const active = segments.filter(
      segment => segment.getAttribute('aria-current') === 'true'
    )
    expect(active).toEqual([segments[2]])
  })
})
