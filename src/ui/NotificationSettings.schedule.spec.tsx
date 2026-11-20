/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { LiveUpdates } from './LiveUpdates'
import { NotificationSettings } from './NotificationSettings'
import { ChatAppProvider } from './chatAppContext'

/*
 * Settings › Notifications, « Notification schedule » (need of Clément,
 * 2026-11-20, as corrected by the orchestrator the same day): the user
 * chooses when they are told, on every device: a switch turns it on, then the
 * days of the week (Monday to Sunday), a start and an end time, and the time
 * zone, the one of the browser by default, shown. « Save » keeps it in the
 * account data `app.twake.chat.notification_schedule`; a module of Synapse
 * turns the master push rule on outside the hours (another change), the
 * client never does. An end before the start is a night (22:00–06:00), never
 * an error. With the switch on and no day chosen, « Save » is refused and
 * the help says to pick a day. Under the switch, the section says whether
 * schedule pauses or resumes notifications next, in the zone of the
 * schedule.
 *
 * Found by role and label: the switch is named after the schedule, each day
 * a checkbox by its full name, the times « Start » and « End » (native time
 * inputs), the button « Save ».
 * A refused save says so in a toast and keeps the account as it was.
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
  jest.useRealTimers()
  localStorage.clear()
})

/** Freezes the clock of `Date` at that instant; every timer still runs. */
const clockAt = (iso: string): void => {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout'
    ]
  })
}

const renderSettings = (
  options: {
    saved?: typeof OFFICE
    isPending?: boolean
    isUnreadable?: boolean
    withLiveUpdates?: boolean
    /** The well-known says `quiet_hours: true`: on unless said (D768). */
    quietHours?: boolean
  } = {}
): { repository: InMemoryChatRepository; analytics: InMemoryAnalytics } => {
  const repository = new InMemoryChatRepository({})
  if (options.saved) repository.notificationSchedule = options.saved
  // The account data not read yet, or not readable
  if (options.isPending) {
    repository.fetchNotificationSchedule = () => new Promise(() => undefined)
  }
  if (options.isUnreadable) {
    repository.fetchNotificationSchedule = () =>
      Promise.reject(new Error('offline'))
  }
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    quietHoursEnabled: options.quietHours ?? true
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {/* What the app mounts once: the sync moves the queries */}
          {options.withLiveUpdates ? <LiveUpdates /> : null}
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

/** The switch, once the account answered. */
const readySwitch = async (): Promise<HTMLInputElement> => {
  await waitFor(async () => {
    expect((await theSwitch()).disabled).toBe(false)
  })
  return theSwitch()
}

/** A day: a box named by its full name (several may be chosen). */
const day = (name: string): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>('checkbox', { name })

const isChosen = (box: HTMLInputElement): boolean => box.checked

const startTime = (): HTMLInputElement =>
  screen.getByLabelText<HTMLInputElement>(/^start/i)
const endTime = (): HTMLInputElement =>
  screen.getByLabelText<HTMLInputElement>(/^end/i)
const saveButton = (): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^save$/i })

/** The zone shown: as text, or as the value of a field. */
const zoneShown = (zone: string): HTMLElement | null =>
  screen.queryByDisplayValue(zone) ??
  screen.queryByText(new RegExp(zone.replace('/', '\\/')))

const scheduleEvents = (analytics: InMemoryAnalytics): readonly object[] =>
  analytics.events.filter(event =>
    event.name.startsWith('notification_schedule')
  )

/** Renders the schedule the account holds, the switch on. */
const renderOffice = async (): Promise<ReturnType<typeof renderSettings>> => {
  const rendered = renderSettings({ saved: OFFICE })
  await waitFor(async () => {
    expect((await theSwitch()).checked).toBe(true)
  })
  return rendered
}

/** Clicks « Save » once it can be clicked. */
const save = async (): Promise<void> => {
  await waitFor(() => {
    expect(saveButton().disabled).toBe(false)
  })
  fireEvent.click(saveButton())
}

describe('the notification schedule in Settings › Notifications', () => {
  // Without the module of Synapse, nothing would apply it (Clément, D768)
  it('is not offered when the homeserver does not apply schedules', async () => {
    renderSettings({ quietHours: false })
    // The page is drawn: the switches of this device are there
    await screen.findByRole('switch', { name: /sound/i })

    expect(
      screen.queryByRole('heading', { name: 'Notification schedule' })
    ).toBeNull()
    expect(screen.queryByRole('switch', { name: /schedule/i })).toBeNull()
  })

  it('a browser moved to another zone can save at once: the new zone, nothing else changed', async () => {
    const { repository } = await renderOffice()

    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        timezone: BROWSER_ZONE
      })
    })
  })

  it('has its own section, its switch off for an account without a schedule', async () => {
    const { repository } = renderSettings()

    expect(
      await screen.findByRole('heading', { name: 'Notification schedule' })
    ).not.toBeNull()
    expect((await readySwitch()).checked).toBe(false)
    expect(repository.notificationSchedule).toBeNull()
  })

  it('cannot be switched before the account answered', async () => {
    renderSettings({ isPending: true })
    // The page is drawn: the switches of this device are there
    await screen.findByRole('switch', { name: /sound/i })

    const toggle = screen.queryByRole<HTMLInputElement>('switch', {
      name: /schedule/i
    })
    expect(toggle === null || toggle.disabled).toBe(true)
  })

  it('cannot be switched when the account could not be read: no default written over saved hours', async () => {
    const { repository } = renderSettings({ isUnreadable: true })
    await screen.findByRole('switch', { name: /sound/i })
    // The read has failed by now
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))

    const toggle = screen.queryByRole<HTMLInputElement>('switch', {
      name: /schedule/i
    })
    expect(toggle === null || toggle.disabled).toBe(true)
    expect(repository.notificationSchedule).toBeNull()
  })

  it('shows the schedule the account holds: its days, its hours and its zone, not the browser’s', async () => {
    await renderOffice()

    for (const name of DAYS.slice(0, 5)) expect(isChosen(day(name))).toBe(true)
    expect(isChosen(day('Saturday'))).toBe(false)
    expect(isChosen(day('Sunday'))).toBe(false)
    expect(startTime().value).toBe('09:00')
    expect(endTime().value).toBe('18:00')
    expect(startTime().type).toBe('time')
    expect(endTime().type).toBe('time')
    expect(zoneShown('Europe/Paris')).not.toBeNull()
  })

  it('says when the saved zone is not the one of the browser, which a save would use', async () => {
    await renderOffice()

    expect(
      await screen.findByText(
        /saved in Europe\/Paris.*saving uses America\/Montreal/i
      )
    ).not.toBeNull()
  })

  it('says nothing of the zones when the saved one is the browser’s', async () => {
    renderSettings({ saved: { ...OFFICE, timezone: BROWSER_ZONE } })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    expect(screen.queryByText(/saving uses/i)).toBeNull()
  })

  it('each save writes the zone of the browser now: moved, saved again, the zone follows', async () => {
    const { repository } = await renderOffice()

    fireEvent.click(day('Saturday'))
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule?.timezone).toBe(BROWSER_ZONE)
    })
  })

  it('turned on and saved, keeps a schedule in the account in the zone of the browser, shown', async () => {
    const { repository } = renderSettings()

    fireEvent.click(await readySwitch())
    expect(zoneShown(BROWSER_ZONE)).not.toBeNull()
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        timezone: BROWSER_ZONE
      })
    })
  })

  it('turned on for an account without a schedule, offers Monday to Friday 09:00–18:00, not written yet', async () => {
    const { repository } = renderSettings()

    fireEvent.click(await readySwitch())

    for (const name of DAYS.slice(0, 5)) expect(isChosen(day(name))).toBe(true)
    expect(isChosen(day('Saturday'))).toBe(false)
    expect(isChosen(day('Sunday'))).toBe(false)
    expect(startTime().value).toBe('09:00')
    expect(endTime().value).toBe('18:00')
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(repository.notificationSchedule).toBeNull()
  })

  it('writes nothing before « Save »', async () => {
    const { repository } = await renderOffice()

    fireEvent.click(day('Saturday'))
    fireEvent.change(startTime(), { target: { value: '08:30' } })
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))

    expect(repository.notificationSchedule).toEqual(OFFICE)
  })

  it('adds a day: Saturday kept in the account once saved, and counted', async () => {
    const { repository, analytics } = await renderOffice()

    fireEvent.click(day('Saturday'))
    await save()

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

  it('removes a day: Friday out of the account once saved', async () => {
    const { repository } = await renderOffice()

    fireEvent.click(day('Friday'))
    await save()

    await waitFor(() => {
      expect([...(repository.notificationSchedule?.days ?? [])].sort()).toEqual(
        [1, 2, 3, 4]
      )
    })
  })

  it('changes the start: 08:30 kept in the account, the rest as it was', async () => {
    const { repository, analytics } = await renderOffice()

    fireEvent.change(startTime(), { target: { value: '08:30' } })
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        timezone: BROWSER_ZONE,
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
    const { repository } = await renderOffice()

    fireEvent.change(startTime(), { target: { value: '22:00' } })
    fireEvent.change(endTime(), { target: { value: '06:00' } })
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        timezone: BROWSER_ZONE,
        start: '22:00',
        end: '06:00'
      })
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('turned off and saved, keeps its days and hours in the account for the next time, and counts it', async () => {
    const { repository, analytics } = await renderOffice()

    fireEvent.click(await theSwitch())
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule).toEqual({
        ...OFFICE,
        timezone: BROWSER_ZONE,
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

  it('refuses to save a schedule turned on without a day: the help says to pick one', async () => {
    const { repository } = await renderOffice()

    for (const name of DAYS.slice(0, 5)) fireEvent.click(day(name))

    await waitFor(() => {
      expect(saveButton().disabled).toBe(true)
    })
    expect(screen.getByText(/(pick|choose|select).*day/i)).not.toBeNull()
    fireEvent.click(saveButton())
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(repository.notificationSchedule).toEqual(OFFICE)

    // One day back: it can be saved again
    fireEvent.click(day('Wednesday'))
    await save()
    await waitFor(() => {
      expect(repository.notificationSchedule?.days).toEqual([3])
    })
  })

  it('counts a change without the time zone: no personal data', async () => {
    const { analytics } = await renderOffice()

    fireEvent.click(day('Saturday'))
    await save()

    await waitFor(() => {
      expect(scheduleEvents(analytics)).not.toEqual([])
    })
    for (const event of scheduleEvents(analytics)) {
      expect(JSON.stringify(event)).not.toContain('Europe/Paris')
      expect(event).not.toHaveProperty('timezone')
    }
  })

  it('a refused save says so in a toast, keeps the account as it was, and can be tried again', async () => {
    const { repository, analytics } = await renderOffice()
    repository.failsNotificationSchedule = true

    fireEvent.click(day('Saturday'))
    await save()

    expect(await screen.findByRole('alert')).not.toBeNull()
    expect(repository.notificationSchedule).toEqual(OFFICE)
    expect(scheduleEvents(analytics)).toContainEqual({
      name: 'notification_schedule_failed',
      errorCode: 'request_failed'
    })

    repository.failsNotificationSchedule = false
    await save()

    await waitFor(() => {
      expect(repository.notificationSchedule?.days).toContain(6)
    })
  })

  it('follows a schedule set on another device, without a reload', async () => {
    const { repository } = renderSettings({ withLiveUpdates: true })
    expect((await readySwitch()).checked).toBe(false)

    act(() => {
      repository.notificationSchedule = OFFICE
      repository.notifyChange([{ kind: 'account' }])
    })

    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })
    expect(startTime().value).toBe('09:00')
    expect(endTime().value).toBe('18:00')
  })

  it('keeps the unsaved edits when another device changes the schedule meanwhile', async () => {
    const { repository } = renderSettings({
      saved: OFFICE,
      withLiveUpdates: true
    })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })
    fireEvent.change(startTime(), { target: { value: '08:30' } })

    act(() => {
      repository.notificationSchedule = { ...OFFICE, start: '10:00' }
      repository.notifyChange([{ kind: 'account' }])
    })
    await act(() => new Promise(resolve => setTimeout(resolve, 100)))

    expect(startTime().value).toBe('08:30')
  })

  it('never touches « Do not disturb »: the moon is the master rule, the module flips it', async () => {
    const { repository } = await renderOffice()
    const saveDoNotDisturb = jest.spyOn(repository, 'saveDoNotDisturb')

    fireEvent.click(day('Saturday'))
    await save()
    await waitFor(() => {
      expect(repository.notificationSchedule?.days).toContain(6)
    })

    expect(saveDoNotDisturb).not.toHaveBeenCalled()
    expect(await repository.fetchDoNotDisturb()).toBe(false)
  })
})

describe('what the section says under the switch, in the zone of the schedule', () => {
  // It describes the schedule, never a state: the module or a moon set by
  // hand may differ (D768)
  it('within the hours: the schedule pauses notifications at the end', async () => {
    // Mon 16/11/2026 10:00 Paris (04:00 in Montreal, the browser)
    clockAt('2026-11-16T09:00:00Z')
    await renderOffice()

    expect(
      await screen.findByText(/the schedule pauses notifications at 18:00/i)
    ).not.toBeNull()
  })

  it('before the hours: the schedule resumes notifications at the start', async () => {
    // Mon 16/11/2026 08:00 Paris (02:00 in Montreal)
    clockAt('2026-11-16T07:00:00Z')
    await renderOffice()

    expect(
      await screen.findByText(/the schedule resumes notifications at 09:00/i)
    ).not.toBeNull()
  })

  it('names the day when the hours begin another day: resumes Monday at 09:00', async () => {
    // Fri 20/11/2026 20:00 Paris
    clockAt('2026-11-20T19:00:00Z')
    await renderOffice()

    expect(
      await screen.findByText(
        /the schedule resumes notifications Monday at 09:00/i
      )
    ).not.toBeNull()
  })

  it('names the day when a night ends tomorrow: pauses Tuesday at 06:00', async () => {
    // Mon 16/11/2026 23:00 Paris, within Monday 22:00–06:00
    clockAt('2026-11-16T22:00:00Z')
    renderSettings({
      saved: { ...OFFICE, days: [1], start: '22:00', end: '06:00' }
    })

    expect(
      await screen.findByText(
        /the schedule pauses notifications Tuesday at 06:00/i
      )
    ).not.toBeNull()
  })

  it('says no day when the change is today', async () => {
    // Mon 16/11/2026 10:00 Paris
    clockAt('2026-11-16T09:00:00Z')
    await renderOffice()

    await screen.findByText(/the schedule pauses notifications at 18:00/i)
    expect(screen.queryByText(/notifications Monday/i)).toBeNull()
  })

  it('two whole days in a row: on Monday it pauses Wednesday at 09:00', async () => {
    // Mon 16/11/2026 10:00 Paris, Monday and Tuesday 09:00–09:00
    clockAt('2026-11-16T09:00:00Z')
    renderSettings({
      saved: { ...OFFICE, days: [1, 2], start: '09:00', end: '09:00' }
    })

    expect(
      await screen.findByText(
        /the schedule pauses notifications Wednesday at 09:00/i
      )
    ).not.toBeNull()
  })

  it('says nothing when the hours never change: every day for 24 h', async () => {
    clockAt('2026-11-16T09:00:00Z')
    renderSettings({
      saved: {
        ...OFFICE,
        days: [1, 2, 3, 4, 5, 6, 7],
        start: '09:00',
        end: '09:00'
      }
    })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    expect(screen.queryByText(/the schedule (pauses|resumes)/i)).toBeNull()
  })

  it('says nothing for a schedule turned off', async () => {
    clockAt('2026-11-16T09:00:00Z')
    renderSettings({ saved: { ...OFFICE, enabled: false } })
    await readySwitch()

    expect(screen.queryByText(/the schedule (pauses|resumes)/i)).toBeNull()
  })
})
