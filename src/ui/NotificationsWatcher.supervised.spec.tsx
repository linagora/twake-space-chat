/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { NotificationsWatcher } from './NotificationsWatcher'
import { ChatAppProvider } from './chatAppContext'

/*
 * D944: a supervised bot account never notifies: no browser notification of
 * its messages, no web push registered for it. A person's account does.
 */
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/rooms', search: '' })
}))
jest.mock('./accounts', () => ({ useAccountsUnread: () => new Map() }))

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = () => null
})

function render(isSupervised: boolean): {
  watchNotifications: jest.Mock
  syncWebPush: jest.Mock
} {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    notifier: new InMemoryNotifier()
  })
  const watchNotifications = jest.fn(() => () => undefined)
  const syncWebPush = jest.fn().mockResolvedValue(true)
  app.notifications.watchNotifications = watchNotifications
  app.notifications.syncWebPush = syncWebPush
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{
            app,
            accountKey: '@a:localhost',
            userId: '@a:localhost',
            ...(isSupervised && { isSupervised: true })
          }}
        >
          <NotificationsWatcher />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { watchNotifications, syncWebPush }
}

describe('NotificationsWatcher of a supervised bot account', () => {
  it('registers no web push and watches no notification', async () => {
    const { watchNotifications, syncWebPush } = render(true)

    await new Promise(resolve => setTimeout(resolve, 100))

    expect(syncWebPush).not.toHaveBeenCalled()
    expect(watchNotifications).not.toHaveBeenCalled()
  })

  it('does both for a person (the control of the two checks above)', async () => {
    const { watchNotifications, syncWebPush } = render(false)

    await waitFor(() => {
      expect(syncWebPush).toHaveBeenCalled()
    })
    expect(watchNotifications).toHaveBeenCalled()
  })
})
