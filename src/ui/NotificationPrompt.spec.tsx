/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { reloadPage } from '@/app/reloadPage'
import { STORAGE_KEYS } from '@/domain/extensions'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { NotificationPrompt } from './NotificationPrompt'
import { ChatAppProvider } from './chatAppContext'

jest.unmock('./NotificationPrompt')
jest.mock('@/app/reloadPage', () => ({ reloadPage: jest.fn() }))

/*
 * Need (ng, 2026-12-09): the browser permission is no longer asked at the
 * first click. On arrival, when this device wants browser notifications
 * (`browser` on), the permission is still `default` and the prompt is not
 * snoozed, a dialog explains and offers « Turn on » (the browser asks on that
 * click) or « Later » (snoozed 7 days on this device). Permission `denied`:
 * the dialog gives the steps of the detected browser and « Reload », or
 * « Later ». `granted` or `unsupported`: no dialog.
 *
 * Test ids: notification-prompt, notification-prompt-enable,
 * notification-prompt-later, notification-prompt-reload.
 */
const DAY = 24 * 60 * 60 * 1000
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'
const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'

let userAgent = jest.spyOn(window.navigator, 'userAgent', 'get')

beforeEach(() => {
  localStorage.clear()
  userAgent = jest
    .spyOn(window.navigator, 'userAgent', 'get')
    .mockReturnValue(CHROME_UA)
})

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  localStorage.clear()
})

const render = (
  options: {
    permission?: InMemoryNotifier['permission']
    browser?: boolean
    answer?: InMemoryNotifier['answer']
  } = {}
): { notifier: InMemoryNotifier; syncWebPush: jest.Mock } => {
  const notifier = new InMemoryNotifier()
  notifier.permission = options.permission ?? 'default'
  notifier.answer = options.answer ?? 'granted'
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
  const syncWebPush = jest.fn().mockResolvedValue(true)
  app.notifications.syncWebPush = syncWebPush
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <NotificationPrompt />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { notifier, syncWebPush }
}

describe('NotificationPrompt, permission not asked yet', () => {
  it('offers to get notified of new messages, with Turn on and Later', () => {
    render()

    const dialog = screen.getByRole('dialog', {
      name: /get notified of new messages/i
    })
    expect(within(dialog).getByRole('button', { name: 'Turn on' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Later' })).toBeTruthy()
    expect(screen.getByTestId('notification-prompt')).toBeTruthy()
  })

  it('asks nothing of the browser until the user clicks', () => {
    const { notifier } = render()

    expect(notifier.permission).toBe('default')
  })

  it('Turn on asks the browser, then sets push up and closes', async () => {
    const { notifier, syncWebPush } = render()

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(notifier.permission).toBe('granted')
    expect(notifier.preferences.browser).toBe(true)
    expect(syncWebPush).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Turn on that the browser refuses closes the dialog and keeps the wish of the device', async () => {
    const { notifier } = render({ answer: 'denied' })

    fireEvent.click(screen.getByTestId('notification-prompt-enable'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(notifier.preferences.browser).toBe(true)
    expect(notifier.permission).toBe('denied')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Later closes it without asking the browser', () => {
    const { notifier } = render()

    fireEvent.click(screen.getByRole('button', { name: 'Later' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(notifier.permission).toBe('default')
  })

  it('Later hides it for 7 days on this device, then it shows again', () => {
    jest.useFakeTimers({ now: new Date('2026-12-09T10:00:00Z') })
    const first = render()
    fireEvent.click(screen.getByTestId('notification-prompt-later'))
    expect(first.notifier.permission).toBe('default')
    document.body.innerHTML = ''

    jest.setSystemTime(new Date('2026-12-09T10:00:00Z').getTime() + 6 * DAY)
    render()
    expect(screen.queryByRole('dialog')).toBeNull()
    document.body.innerHTML = ''

    jest.setSystemTime(new Date('2026-12-09T10:00:00Z').getTime() + 8 * DAY)
    render()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('stays hidden while the snooze of this device lasts (an epoch in ms)', () => {
    localStorage.setItem(
      STORAGE_KEYS.notificationPromptSnoozed,
      String(Date.now() + DAY)
    )
    render()

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is closed by Escape like a Later', () => {
    render()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not show when this device turned browser notifications off', () => {
    render({ browser: false })

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('NotificationPrompt, nothing to ask', () => {
  it.each(['granted', 'unsupported'] as const)(
    'does not show when the permission is %s',
    permission => {
      render({ permission })

      expect(screen.queryByRole('dialog')).toBeNull()
    }
  )
})

describe('NotificationPrompt, permission denied', () => {
  it('explains how to unblock in Chrome, Edge, Arc, Dia and Brave', () => {
    render({ permission: 'denied' })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/site icon/i)).toBeTruthy()
    expect(within(dialog).queryByText(/padlock/i)).toBeNull()
    expect(within(dialog).queryByText(/Websites/i)).toBeNull()
  })

  it('explains it with the padlock in Firefox', () => {
    userAgent.mockReturnValue(FIREFOX_UA)
    render({ permission: 'denied' })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/padlock/i)).toBeTruthy()
    expect(within(dialog).queryByText(/site icon/i)).toBeNull()
  })

  it('explains it in the Settings of Safari', () => {
    userAgent.mockReturnValue(SAFARI_UA)
    render({ permission: 'denied' })

    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText(/Safari › Settings › Websites/i)
    ).toBeTruthy()
    expect(within(dialog).queryByText(/padlock/i)).toBeNull()
  })

  it('offers Reload and Later, no Turn on', () => {
    render({ permission: 'denied' })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Reload' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Later' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Turn on' })).toBeNull()
  })

  it('shows even when an earlier refusal left the wish of the device off', () => {
    render({ permission: 'denied', browser: false })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Reload' })).toBeTruthy()
    expect(within(dialog).getByText(/site icon/i)).toBeTruthy()
  })

  it('stays hidden when denied but snoozed, whatever the wish', () => {
    localStorage.setItem(
      STORAGE_KEYS.notificationPromptSnoozed,
      String(Date.now() + DAY)
    )
    render({ permission: 'denied', browser: false })

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Reload saves the wish to be notified on this device, then reloads the page', async () => {
    const { notifier } = render({
      permission: 'denied',
      browser: false,
      answer: 'denied'
    })

    fireEvent.click(screen.getByTestId('notification-prompt-reload'))

    await waitFor(() => {
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })
    expect(notifier.preferences.browser).toBe(true)
    expect(notifier.permission).toBe('denied')
  })

  it('Later snoozes it for 7 days too', () => {
    jest.useFakeTimers({ now: new Date('2026-12-09T10:00:00Z') })
    render({ permission: 'denied' })
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    document.body.innerHTML = ''

    jest.setSystemTime(new Date('2026-12-09T10:00:00Z').getTime() + 3 * DAY)
    render({ permission: 'denied' })

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
