/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, waitFor } from '@testing-library/react'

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
 * Need (ng, 2026-12-09): the browser permission is no longer asked at the
 * first click or key anywhere on the page: the arrival dialog
 * (NotificationPrompt) asks, with an explanation. Push is still set up at
 * start.
 */
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/rooms', search: '' })
}))

jest.mock('./accounts', () => ({ useAccountsUnread: () => new Map() }))

beforeAll(() => {
  // jsdom draws nothing: no favicon
  HTMLCanvasElement.prototype.getContext = () => null
})

const render = (): { notifier: InMemoryNotifier; syncWebPush: jest.Mock } => {
  const notifier = new InMemoryNotifier()
  notifier.permission = 'default'
  notifier.preferences = { browser: true, sound: false, showText: true }
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    notifier
  })
  const syncWebPush = jest.fn().mockResolvedValue(true)
  app.notifications.syncWebPush = syncWebPush
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <NotificationsWatcher />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { notifier, syncWebPush }
}

describe('NotificationsWatcher, the permission', () => {
  it('still sets push up at start', async () => {
    const { syncWebPush } = render()

    await waitFor(() => {
      expect(syncWebPush).toHaveBeenCalled()
    })
  })

  it('is not asked at the first click anywhere on the page', async () => {
    const { notifier, syncWebPush } = render()
    await waitFor(() => {
      expect(syncWebPush).toHaveBeenCalled()
    })
    const syncs = syncWebPush.mock.calls.length

    fireEvent.click(document.body)
    await new Promise(resolve => setTimeout(resolve))

    expect(notifier.permission).toBe('default')
    expect(syncWebPush).toHaveBeenCalledTimes(syncs)
  })

  it('is not asked at the first key either', async () => {
    const { notifier } = render()

    fireEvent.keyDown(document.body, { key: 'a' })
    await new Promise(resolve => setTimeout(resolve))

    expect(notifier.permission).toBe('default')
  })
})
