/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsScreen } from './SettingsScreen'
import { ChatAppProvider } from './chatAppContext'

// D943: the « Bots » entry of the Settings shows where the side service
// answers for the bot accounts, and nowhere else.
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useParams: () => ({}),
  useLocation: () => ({ pathname: '/settings', search: '', key: 'k' }),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: () => Promise.resolve() })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start }: { start: unknown }) => start,
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))

function setup(botAccounts?: InMemoryBotAccounts): void {
  stubMediaBrowser()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(botAccounts && { botAccounts })
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider
          value={{
            app,
            accountKey: '@alice:localhost',
            userId: '@alice:localhost'
          }}
        >
          <SettingsScreen />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('SettingsScreen, Bots', () => {
  it('shows a « Bots » entry where the side service answers', async () => {
    setup(new InMemoryBotAccounts())

    const entry = await screen.findByTestId('open-bots')
    expect(entry.textContent).toContain('Bots')
  })

  it('shows no entry without a side service or a Twake SSO session', async () => {
    setup()

    expect(await screen.findByTestId('open-notifications')).toBeTruthy()
    expect(screen.queryByTestId('open-bots')).toBeNull()
  })

  it('shows no entry where the deployment has no bots (404 M_NOT_FOUND)', async () => {
    const port = new InMemoryBotAccounts({ isSupported: false })
    const asked = jest.spyOn(port, 'fetchBots')
    setup(port)

    expect(await screen.findByTestId('open-notifications')).toBeTruthy()
    await waitFor(() => {
      expect(asked).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('open-bots')).toBeNull()
  })
})
