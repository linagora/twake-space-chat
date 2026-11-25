/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { SHORTCUT_ACTIONS } from '@/domain/shortcuts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsScreen } from './SettingsScreen'
import { ChatAppProvider } from './chatAppContext'

/*
 * Settings › Shortcuts (Clément, 2026-11-20): a section of its own, right
 * after « Appearance », at /settings/shortcuts.
 */

let mockSection: string | undefined
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ section: mockSection }),
  useLocation: () => ({ pathname: '/settings', search: '', key: 'k' }),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => Promise.resolve(),
    state: { status: 'ready', accounts: [], activeUserId: '@me:test' }
  })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'Me', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@me:test'

async function renderSettings(
  section: string | undefined
): Promise<{ analytics: InMemoryAnalytics }> {
  stubMediaBrowser()
  mockSection = section
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <SettingsScreen />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  return { analytics }
}

describe('the Shortcuts section of the Settings', () => {
  it('comes right after « Appearance » in the list', async () => {
    await renderSettings(undefined)

    const entries = [
      ...document.querySelectorAll<HTMLElement>('[data-testid^="open-"]')
    ].map(entry => entry.dataset.testid)
    const appearance = entries.indexOf('open-appearance')

    expect(appearance).toBeGreaterThanOrEqual(0)
    expect(entries[appearance + 1]).toBe('open-shortcuts')
  })

  it('opens at /settings/shortcuts, and counts the visit', async () => {
    const { analytics } = await renderSettings(undefined)

    fireEvent.click(screen.getByTestId('open-shortcuts'))

    expect(mockNavigate).toHaveBeenCalledWith('/settings/shortcuts')
    expect(analytics.events).toContainEqual({
      name: 'settings_opened',
      what: 'shortcuts',
      input: 'pointer'
    })
  })

  it('shows a row for each of the five actions', async () => {
    await renderSettings('shortcuts')

    expect(screen.getByTestId('settings-shortcuts')).toBeTruthy()
    SHORTCUT_ACTIONS.forEach(action => {
      expect(screen.getByTestId(`shortcut-${action}`)).toBeTruthy()
    })
  })
})
