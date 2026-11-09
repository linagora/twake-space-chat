/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { readConfig } from '@/app/config'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { App } from './App'

// An account the server signed out while others stay (D373) says so in a
// toast, « Add again », that stays until closed (it has an action, D636);
// « Add again » opens the add-account dialog for that account

jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name ? `${key} ${options.name}` : key,
    lang: 'en'
  })
}))

// The screens around the toast: not what this spec checks
jest.mock('react-router', () => ({
  BrowserRouter: ({ children }: { children: unknown }) => children
}))
jest.mock('./RoomsScreen', () => ({ RoomsScreen: () => null }))
jest.mock('./LiveUpdates', () => ({ LiveUpdates: () => null }))
jest.mock('./ErrorReportingConsent', () => ({
  ErrorReportingConsent: () => null
}))
jest.mock('./useThemeMode', () => ({ SharedTheme: () => null }))
jest.mock('./sharedLanguage', () => ({ SharedLanguage: () => null }))
jest.mock('./BackgroundAccount', () => ({ BackgroundAccount: () => null }))

const ENDED = '@gone:other.org'
const mockDismissEnded = jest.fn()
let mockSession: unknown
jest.mock('@/app/session', () => ({
  MAX_ACCOUNTS: 5,
  useSession: () => mockSession
}))

function account(userId: string): {
  app: ReturnType<typeof createChatApp>
  userId: string
  homeserverUrl: string
  accountKey: string
  platform: null
} {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({ rooms: [] })),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  return {
    app,
    userId,
    homeserverUrl: 'http://localhost:8008',
    accountKey: userId,
    platform: null
  }
}

function renderApp(): void {
  mockSession = {
    state: {
      status: 'ready',
      accounts: [account('@me:localhost')],
      activeUserId: '@me:localhost',
      endedUserId: ENDED
    },
    takeOver: jest.fn(),
    dismissEnded: mockDismissEnded,
    discoverLogin: jest.fn(() => new Promise(() => undefined))
  }
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <App config={readConfig()} />
    </QueryClientProvider>
  )
}

describe('an account the server signed out', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('says its session ended, with « Add again »', async () => {
    renderApp()
    const toast = await screen.findByTestId('account-ended')
    expect(within(toast).queryByText(`accounts.ended ${ENDED}`)).not.toBe(null)
    expect(
      within(toast)
        .getByRole('button', { name: 'accounts.addAgain' })
        .getAttribute('data-testid')
    ).toBe('account-add-again')
  })

  it('stays until closed', async () => {
    jest.useFakeTimers()
    renderApp()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
    expect(screen.queryByTestId('account-ended')).not.toBe(null)
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    expect(screen.queryByTestId('account-ended')).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('account-ended')).toBe(null)
    })
  })

  it('« Add again » opens the add-account dialog for that account', async () => {
    renderApp()
    fireEvent.click(
      await screen.findByRole('button', { name: 'accounts.addAgain' })
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByDisplayValue(ENDED)).toBe(
      within(dialog).getByLabelText('accounts.server')
    )
    await waitFor(() => {
      expect(screen.queryByTestId('account-ended')).toBe(null)
    })
  })
})
