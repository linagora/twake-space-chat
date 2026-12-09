/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { NotificationSettings } from './NotificationSettings'
import { ChatAppProvider } from './chatAppContext'

/*
 * Settings › Notifications › On this device (ng, 2026-12-09): with the
 * permission denied, the steps of the detected browser replace the generic
 * line; with browser notifications on and granted, « Send a test
 * notification » shows a system notification at once, with a help line when
 * nothing shows. Test id: notification-test.
 */
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/notifications', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

beforeAll(() => {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

afterEach(() => {
  jest.restoreAllMocks()
})

const render = (options: {
  permission: InMemoryNotifier['permission']
  browser?: boolean
  userAgent?: string
}): InMemoryNotifier => {
  jest
    .spyOn(window.navigator, 'userAgent', 'get')
    .mockReturnValue(options.userAgent ?? CHROME_UA)
  const notifier = new InMemoryNotifier()
  notifier.permission = options.permission
  notifier.preferences = {
    browser: options.browser ?? true,
    sound: false,
    showText: true
  }
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    notifier
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          {withToasts(<NotificationSettings />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return notifier
}

describe('Settings › On this device, permission denied', () => {
  it('gives the steps of Chrome and its kin', () => {
    render({ permission: 'denied' })

    expect(screen.getByText(/site icon/i)).toBeTruthy()
    expect(screen.queryByText(/blocks notifications for this site/i)).toBeNull()
  })

  it('gives the steps of Firefox', () => {
    render({ permission: 'denied', userAgent: FIREFOX_UA })

    expect(screen.getByText(/padlock/i)).toBeTruthy()
    expect(screen.queryByText(/site icon/i)).toBeNull()
  })

  it('shows the switch off while blocked, even when the device wishes to be notified', () => {
    render({ permission: 'denied', browser: true })

    expect(screen.getByTestId('browser-notifications')).toHaveProperty(
      'checked',
      false
    )
  })

  it('offers no test while the browser blocks notifications', () => {
    render({ permission: 'denied' })

    expect(screen.queryByTestId('notification-test')).toBeNull()
  })
})

describe('Settings › On this device, a test notification', () => {
  it('shows a system notification right away on a click', async () => {
    const notifier = render({ permission: 'granted' })

    fireEvent.click(
      screen.getByRole('button', { name: 'Send a test notification' })
    )

    await waitFor(() => {
      expect(notifier.shown).toHaveLength(1)
    })
    expect(notifier.shown[0]?.title).toBeTruthy()
  })

  it('has a static test id', () => {
    render({ permission: 'granted' })

    expect(screen.getByTestId('notification-test')).toBeTruthy()
  })

  it('says what to do when nothing shows: system settings, a window open, one browser only', () => {
    render({ permission: 'granted' })

    const help = screen.getByText(/System Settings/i)
    expect(help.textContent).toMatch(/Windows/i)
    expect(screen.getByText(/keep a (browser )?window open/i)).toBeTruthy()
    expect(screen.getByText(/one browser only/i)).toBeTruthy()
  })

  it.each([
    [
      'browser notifications off',
      { permission: 'granted' as const, browser: false }
    ],
    ['permission not asked', { permission: 'default' as const }],
    ['browser without notifications', { permission: 'unsupported' as const }]
  ])('is not offered with %s', (_name, options) => {
    render(options)

    expect(
      screen.queryByRole('button', { name: 'Send a test notification' })
    ).toBeNull()
    expect(within(document.body).queryByTestId('notification-test')).toBeNull()
  })
})
