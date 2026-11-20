/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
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
 * Settings › Notifications, « Notification schedule » (need of Clément,
 * 2026-11-20): the user chooses when they are told, on every device: a switch
 * turns it on, then the days of the week (Monday to Sunday), a start and an
 * end time, and the time zone, the one of the browser by default, shown. It
 * is kept in the account data `app.twake.chat.notification_schedule`. An
 * end before the start is a night (22:00–06:00), never an error.
 *
 * Choices of the spec, on the conventions of the page: each change is saved
 * at once, as the other switches of the page; a refused save says so in a
 * toast and shows what the account still holds. Found by role and label:
 * the switch is named after the schedule, each day by its full name, the
 * times « Start » and « End ».
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/notifications', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'
// The zone of the browser, not the one of Jest (UTC)
const BROWSER_ZONE = 'America/Montreal'

const OFFICE = {
  enabled: true,
  timezone: 'Europe/Paris',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00'
}

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
]

beforeAll(() => {
  // jsdom has no media queries: none matches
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

beforeEach(() => {
  localStorage.clear()
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with the receiver of each call
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions
  jest
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolved.call(this), timeZone: BROWSER_ZONE }
    })
})

afterEach(() => {
  jest.restoreAllMocks()
  localStorage.clear()
})

const renderSettings = (
  options: { saved?: typeof OFFICE; isPending?: boolean } = {}
): { repository: InMemoryChatRepository; analytics: InMemoryAnalytics } => {
  const repository = new InMemoryChatRepository({})
  if (options.saved) repository.notificationSchedule = options.saved
  // The account data not read yet
  if (options.isPending) {
    repository.fetchNotificationSchedule = () => new Promise(() => undefined)
  }
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {withToasts(<NotificationSettings />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { repository, analytics }
}

/** The switch of the schedule, once the page is drawn. */
const theSwitch = (): Promise<HTMLInputElement> =>
  screen.findByRole<HTMLInputElement>('switch', { name: /schedule/i })

/** A day, a box or a toggle button, by its full name. */
const day = (name: string): HTMLElement =>
  screen.queryByRole('checkbox', { name }) ??
  screen.getByRole('button', { name })

const isChosen = (element: HTMLElement): boolean =>
  element instanceof HTMLInputElement
    ? element.checked
    : element.getAttribute('aria-pressed') === 'true'

const startTime = (): HTMLInputElement =>
  screen.getByLabelText<HTMLInputElement>(/^start/i)
const endTime = (): HTMLInputElement =>
  screen.getByLabelText<HTMLInputElement>(/^end/i)

/** The zone shown: as text, or as the value of a field. */
const zoneShown = (zone: string): HTMLElement | null =>
  screen.queryByDisplayValue(zone) ??
  screen.queryByText(new RegExp(zone.replace('/', '\\/')))

const scheduleEvents = (analytics: InMemoryAnalytics): readonly object[] =>
  analytics.events.filter(event =>
    event.name.startsWith('notification_schedule')
  )

describe('the notification schedule in Settings › Notifications', () => {
  it('has its own section, its switch off for an account without a schedule', async () => {
    renderSettings()

    expect(
      await screen.findByRole('heading', { name: 'Notification schedule' })
    ).not.toBeNull()
    await waitFor(async () => {
      expect((await theSwitch()).disabled).toBe(false)
    })
    expect((await theSwitch()).checked).toBe(false)
  })

  it('cannot be switched before the account answered: nothing written over it', async () => {
    renderSettings({ isPending: true })
    // The page is drawn: the switches of this device are there
    await screen.findByRole('switch', { name: /sound/i })

    const toggle = screen.queryByRole<HTMLInputElement>('switch', {
      name: /schedule/i
    })
    expect(toggle === null || toggle.disabled).toBe(true)
  })

  it('turned on, keeps a schedule in the account in the zone of the browser, and shows the zone', async () => {
    const { repository } = renderSettings()
    const toggle = await theSwitch()
    await waitFor(() => {
      expect(toggle.disabled).toBe(false)
    })

    fireEvent.click(toggle)

    await waitFor(() => {
      expect(repository.notificationSchedule?.enabled).toBe(true)
    })
    expect(repository.notificationSchedule?.timezone).toBe(BROWSER_ZONE)
    expect((await theSwitch()).checked).toBe(true)
    expect(zoneShown(BROWSER_ZONE)).not.toBeNull()
    // Each day and both times are offered, named
    for (const name of DAYS) expect(day(name)).not.toBeNull()
    expect(startTime().type).toBe('time')
    expect(endTime().type).toBe('time')
  })

  it('shows the schedule the account holds: its days, its hours and its zone, not the browser’s', async () => {
    renderSettings({ saved: OFFICE })

    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })
    for (const name of DAYS.slice(0, 5)) expect(isChosen(day(name))).toBe(true)
    expect(isChosen(day('Saturday'))).toBe(false)
    expect(isChosen(day('Sunday'))).toBe(false)
    expect(startTime().value).toBe('09:00')
    expect(endTime().value).toBe('18:00')
    expect(zoneShown('Europe/Paris')).not.toBeNull()
    expect(zoneShown(BROWSER_ZONE)).toBeNull()
  })

  it('adds a day: Saturday kept in the account, and counted', async () => {
    const { repository, analytics } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.click(day('Saturday'))

    await waitFor(() => {
      expect([...(repository.notificationSchedule?.days ?? [])].sort()).toEqual(
        [1, 2, 3, 4, 5, 6]
      )
    })
    expect(isChosen(day('Saturday'))).toBe(true)
    expect(scheduleEvents(analytics)).toContainEqual(
      expect.objectContaining({
        name: 'notification_schedule_changed',
        enabled: true,
        days: 6,
        start: '09:00',
        end: '18:00'
      })
    )
  })

  it('removes a day: Friday out of the account', async () => {
    const { repository } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.click(day('Friday'))

    await waitFor(() => {
      expect([...(repository.notificationSchedule?.days ?? [])].sort()).toEqual(
        [1, 2, 3, 4]
      )
    })
  })

  it('changes the start: 08:30 kept in the account, the rest as it was', async () => {
    const { repository, analytics } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.change(startTime(), { target: { value: '08:30' } })

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        start: '08:30'
      })
    })
    expect(scheduleEvents(analytics)).toContainEqual(
      expect.objectContaining({
        name: 'notification_schedule_changed',
        enabled: true,
        days: 5,
        start: '08:30',
        end: '18:00'
      })
    )
  })

  it('takes an end before the start as a night, never as an error', async () => {
    const { repository } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.change(startTime(), { target: { value: '22:00' } })
    await waitFor(() => {
      expect(repository.notificationSchedule?.start).toBe('22:00')
    })
    fireEvent.change(endTime(), { target: { value: '06:00' } })

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        start: '22:00',
        end: '06:00'
      })
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('turned off, keeps its days and hours in the account for the next time, and counts it', async () => {
    const { repository, analytics } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.click(await theSwitch())

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        enabled: false
      })
    })
    expect((await theSwitch()).checked).toBe(false)
    expect(scheduleEvents(analytics)).toContainEqual(
      expect.objectContaining({
        name: 'notification_schedule_changed',
        enabled: false
      })
    )
  })

  it('counts a change without the time zone: no personal data', async () => {
    const { analytics } = renderSettings({ saved: OFFICE })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    fireEvent.click(day('Saturday'))

    await waitFor(() => {
      expect(scheduleEvents(analytics)).not.toEqual([])
    })
    for (const event of scheduleEvents(analytics)) {
      expect(JSON.stringify(event)).not.toContain('Europe/Paris')
      expect(event).not.toHaveProperty('timezone')
    }
  })

  it('a refused save says so in a toast, shows what the account holds, and can be tried again', async () => {
    const { repository, analytics } = renderSettings()
    repository.failsNotificationSchedule = true
    const toggle = await theSwitch()
    await waitFor(() => {
      expect(toggle.disabled).toBe(false)
    })

    fireEvent.click(toggle)

    expect(await screen.findByRole('alert')).not.toBeNull()
    await waitFor(async () => {
      const again = await theSwitch()
      expect(again.disabled).toBe(false)
      expect(again.checked).toBe(false)
    })
    expect(repository.notificationSchedule).toBeNull()
    expect(scheduleEvents(analytics)).toContainEqual({
      name: 'notification_schedule_failed',
      errorCode: 'request_failed'
    })

    repository.failsNotificationSchedule = false
    fireEvent.click(await theSwitch())

    await waitFor(() => {
      expect(repository.notificationSchedule?.enabled).toBe(true)
    })
  })

  it('never touches « Do not disturb »: the moon is the master rule, the schedule is not', async () => {
    const { repository } = renderSettings()
    const saveDoNotDisturb = jest.spyOn(repository, 'saveDoNotDisturb')
    const toggle = await theSwitch()
    await waitFor(() => {
      expect(toggle.disabled).toBe(false)
    })

    fireEvent.click(toggle)
    await waitFor(() => {
      expect(repository.notificationSchedule?.enabled).toBe(true)
    })

    expect(saveDoNotDisturb).not.toHaveBeenCalled()
    expect(await repository.fetchDoNotDisturb()).toBe(false)
  })
})
