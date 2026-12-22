/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { type RoomMeeting } from '@/domain/roomMeetings'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { stubTabs } from '@/test/stubTabs'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('@/app/twakeSpace', () => ({
  ...jest.requireActual<Record<string, unknown>>('@/app/twakeSpace'),
  openCallInTwakeSpace: jest.fn()
}))

const ME = '@me:twake.test'
const ROOM = '!room:twake.test'
const CALENDAR = 'https://twake.test/calendar'
const MEET = 'https://meet.twake.test'
const VIDEO = 'https://meet.twake.test/abc-defg-hij'
const JOIN = 'Join'

const SECTION = 'Meetings'
const ASSOCIATE = 'Associate a meeting'
const PICK = 'Pick from my calendar'
const NEW_MEETING = 'New meeting'
const SEE_ALL = 'See all'
const SEE_IN_CALENDAR = 'See in your Calendar'
const SHARE = 'Share in the room'
const REMOVE = 'Remove'
const UNAVAILABLE = 'Details unavailable'
const actionsOf = (title: string): string => `Actions of ${title}`

const meeting = (
  title: string,
  start: string,
  end: string,
  overrides: Partial<AnnouncedMeeting> = {}
): AnnouncedMeeting => ({
  uid: `uid-${title}`,
  title,
  start,
  end,
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: `${CALENDAR}/events/uid-${title}`,
  attendees: [],
  ...overrides
})

const REVIEW = meeting(
  'Sprint review',
  '2099-01-05T10:00:00Z',
  '2099-01-05T11:00:00Z'
)
const RETRO = meeting('Retro', '2099-01-06T14:00:00Z', '2099-01-06T15:00:00Z')
const PLANNING = meeting(
  'Planning',
  '2099-01-07T09:00:00Z',
  '2099-01-07T10:00:00Z'
)
const DEMO = meeting('Demo', '2099-01-08T09:00:00Z', '2099-01-08T10:00:00Z')
const KICKOFF = meeting(
  'Kick-off',
  '2020-01-06T09:00:00Z',
  '2020-01-06T10:00:00Z'
)

const associated = (
  id: string,
  entry: AnnouncedMeeting | null
): RoomMeeting => ({ id, meeting: entry })

const CREATED = {
  uid: 'uid-new',
  title: 'Design review',
  start: '2099-02-02T10:00:00Z',
  end: '2099-02-02T11:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: `${CALENDAR}/events/uid-new`,
  attendees: [{ email: 'me@twake.test', name: 'Me' }]
}

const info: RoomInfo = {
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

interface Seed {
  meetings?: readonly RoomMeeting[]
  canChange?: boolean
  room?: Room
  scheduler?: InMemoryMeetingScheduler | null
  calendarUrl?: string | null
  meetUrl?: string | null
  lang?: SupportedLanguage
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  scheduler: InMemoryMeetingScheduler
}

function renderPane({
  meetings = [],
  canChange = true,
  room = aRoom({ id: ROOM, name: 'General' }),
  scheduler = new InMemoryMeetingScheduler(),
  calendarUrl = CALENDAR,
  meetUrl = MEET,
  lang = 'en'
}: Seed = {}): Pane {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [room],
    infos: [info],
    messages: { [ROOM]: [aMessage()] }
  })
  repository.syncState = 'ready'
  repository.roomMeetings.set(ROOM, [...meetings])
  repository.canChangeMeetings = canChange
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    ownPowerLevel: canChange ? 50 : 0
  })
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    meetUrl,
    ...(scheduler ? { meetingScheduler: scheduler } : {})
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang={lang}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              twakeCalendarUrl: calendarUrl
            }}
          >
            {withToasts(
              <>
                <LiveUpdates />
                <InfoPanel roomId={ROOM} onClose={() => undefined} />
              </>
            )}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return {
    repository,
    analytics,
    scheduler: scheduler ?? new InMemoryMeetingScheduler()
  }
}

const paneShown = (): Promise<HTMLElement> => screen.findByTestId('info-search')

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

async function meetingsSection(heading = SECTION): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: heading })
  return screen.getByTestId('room-meetings')
}

function titlesIn(element: HTMLElement, titles: readonly string[]): string[] {
  const text = element.textContent
  return titles
    .filter(title => text.includes(title))
    .sort((a, b) => text.indexOf(a) - text.indexOf(b))
}

const ALL_TITLES = [
  REVIEW.title,
  RETRO.title,
  PLANNING.title,
  DEMO.title,
  KICKOFF.title,
  CREATED.title
]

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

async function openActionsOf(title: string): Promise<HTMLElement> {
  const section = await meetingsSection()
  fireEvent.click(
    await within(section).findByRole('button', { name: actionsOf(title) })
  )
  return screen.findByRole('menu')
}

const tracked = (analytics: InMemoryAnalytics, name: string): unknown[] =>
  analytics.events.filter(event => event.name === name)

const fromCalendar = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await Promise.resolve()
  })

const cardTitles = async (
  repository: InMemoryChatRepository
): Promise<string[]> =>
  (await repository.fetchRoomMessages(ROOM)).flatMap(message =>
    message.calendarEvent ? [message.calendarEvent.title] : []
  )

describe('the meetings of a room in its info pane', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('the section', () => {
    it('is absent when the room has no meeting and the user may not associate one', async () => {
      renderPane({ canChange: false })

      await paneShown()
      await settle()

      expect(screen.queryByRole('heading', { name: SECTION })).toBeNull()
      expect(screen.queryByRole('button', { name: ASSOCIATE })).toBeNull()
    })

    it('offers « Associate a meeting » to a member allowed, in a room without one yet', async () => {
      renderPane({ canChange: true })

      const section = await meetingsSection()

      expect(
        within(section).getByRole('button', { name: ASSOCIATE })
      ).toBeTruthy()
    })

    it('offers no « Associate a meeting » to a member who may not change them', async () => {
      renderPane({
        canChange: false,
        meetings: [associated('a', REVIEW)]
      })

      const section = await meetingsSection()
      await settle()

      expect(within(section).getByText(REVIEW.title)).toBeTruthy()
      expect(
        within(section).queryByRole('button', { name: ASSOCIATE })
      ).toBeNull()
    })

    it('offers no « Associate a meeting » without the form of Twake Calendar in Chat', async () => {
      renderPane({ canChange: true, scheduler: null })

      await paneShown()
      await settle()

      expect(screen.queryByRole('button', { name: ASSOCIATE })).toBeNull()
      expect(screen.queryByRole('heading', { name: SECTION })).toBeNull()
    })

    it('offers no « Associate a meeting » where the deployment has no Twake Calendar', async () => {
      renderPane({
        canChange: true,
        calendarUrl: null,
        meetings: [associated('r', REVIEW)]
      })

      const section = await meetingsSection()
      await within(section).findByText(REVIEW.title)

      expect(
        within(section).queryByRole('button', { name: ASSOCIATE })
      ).toBeNull()
    })

    it('shows the next three meetings not yet ended, the soonest first', async () => {
      renderPane({
        meetings: [
          associated('d', DEMO),
          associated('k', KICKOFF),
          associated('p', PLANNING),
          associated('r', REVIEW),
          associated('t', RETRO)
        ]
      })

      const section = await meetingsSection()
      await within(section).findByText(REVIEW.title)

      expect(titlesIn(section, ALL_TITLES)).toEqual([
        REVIEW.title,
        RETRO.title,
        PLANNING.title
      ])
    })

    it('gives each meeting the month and day of its tile, its title, its date and its hours', async () => {
      renderPane({ meetings: [associated('r', REVIEW)] })

      const section = await meetingsSection()
      const title = await within(section).findByText(REVIEW.title)
      const row = title.closest('li') ?? section

      expect(within(row).getByText('5', { exact: true })).toBeTruthy()
      expect(within(row).getByText('Jan', { exact: true })).toBeTruthy()
      expect(within(row).queryByTestId('room-meeting-icon')).toBeNull()
      expect(row.textContent).toMatch(/Jan 5/)
      expect(row.textContent).toMatch(/10:00/)
      expect(row.textContent).toMatch(/11:00/)
    })

    it.each([
      ['en' as const, SECTION, /10:00.*11:00/],
      ['fr' as const, 'Réunions', /10:00.*11:00/]
    ])(
      'gives the whole range of the hours in the row, uncut (%s)',
      async (lang, heading, hours) => {
        renderPane({ meetings: [associated('r', REVIEW)], lang })

        const section = await meetingsSection(heading)
        const title = await within(section).findByText(REVIEW.title)
        const row = title.closest('li') ?? section

        expect(row.textContent).toMatch(hours)
        expect(row.textContent).not.toContain('…')
        expect(row.textContent).not.toContain('...')
      }
    )

    it('offers « See all » when the room has more meetings than it shows', async () => {
      renderPane({
        meetings: [
          associated('d', DEMO),
          associated('p', PLANNING),
          associated('r', REVIEW),
          associated('t', RETRO)
        ]
      })

      const section = await meetingsSection()

      expect(
        await within(section).findByRole('button', { name: SEE_ALL })
      ).toBeTruthy()
    })

    it('offers no « See all » when every meeting shows', async () => {
      renderPane({
        meetings: [associated('r', REVIEW), associated('t', RETRO)]
      })

      const section = await meetingsSection()
      await within(section).findByText(RETRO.title)

      expect(
        within(section).queryByRole('button', { name: SEE_ALL })
      ).toBeNull()
    })

    it('shows a meeting whose details cannot be read as such', async () => {
      renderPane({ meetings: [associated('x', null)] })

      const section = await meetingsSection()

      expect(await within(section).findByText(UNAVAILABLE)).toBeTruthy()
    })

    it('shows the meeting in place of « Details unavailable » once its keys arrive', async () => {
      const { repository } = renderPane({ meetings: [associated('x', null)] })
      const section = await meetingsSection()
      await within(section).findByText(UNAVAILABLE)

      act(() => {
        repository.roomMeetings.set(ROOM, [associated('x', REVIEW)])
        repository.notifyChange()
      })

      expect(await within(section).findByText(REVIEW.title)).toBeTruthy()
      expect(within(section).queryByText(UNAVAILABLE)).toBeNull()
    })

    it('is there in a direct room too', async () => {
      renderPane({
        room: aRoom({ id: ROOM, name: 'Bob', kind: 'direct' }),
        meetings: [associated('r', REVIEW)]
      })

      const section = await meetingsSection()

      expect(await within(section).findByText(REVIEW.title)).toBeTruthy()
    })
  })

  describe('« See all »', () => {
    const many = [
      associated('d', DEMO),
      associated('k', KICKOFF),
      associated('p', PLANNING),
      associated('r', REVIEW),
      associated('t', RETRO)
    ]

    it('shows every meeting of the room in the pane, the upcoming soonest first', async () => {
      const { analytics } = renderPane({ meetings: many })
      const section = await meetingsSection()

      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )

      const back = await screen.findByRole('button', { name: 'Back' })
      const view = screen.getByTestId('info-panel')
      expect(view.contains(back)).toBe(true)
      expect(screen.queryByTestId('room-meetings')).toBeNull()
      const shown = titlesIn(view, ALL_TITLES)
      expect([...shown].sort()).toEqual(
        [DEMO, KICKOFF, PLANNING, REVIEW, RETRO].map(m => m.title).sort()
      )
      expect(shown.filter(title => title !== KICKOFF.title)).toEqual([
        REVIEW.title,
        RETRO.title,
        PLANNING.title,
        DEMO.title
      ])
      expect(tracked(analytics, 'room_meetings_opened')).toEqual([
        expect.objectContaining({ roomId: ROOM })
      ])
    })

    it('shows the ended meetings after the upcoming ones, the most recently ended first, and one unreadable last', async () => {
      const ONBOARDING = meeting(
        'Onboarding',
        '2019-03-04T09:00:00Z',
        '2019-03-04T10:00:00Z'
      )
      const WRAP_UP = meeting(
        'Wrap-up',
        '2021-06-07T09:00:00Z',
        '2021-06-07T10:00:00Z'
      )
      renderPane({
        meetings: [
          associated('k', KICKOFF),
          associated('x', null),
          associated('o', ONBOARDING),
          associated('d', DEMO),
          associated('w', WRAP_UP),
          associated('r', REVIEW),
          associated('p', PLANNING),
          associated('t', RETRO)
        ]
      })
      const section = await meetingsSection()

      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )

      await screen.findByRole('button', { name: 'Back' })
      expect(
        titlesIn(screen.getByTestId('info-panel'), [
          ...ALL_TITLES,
          ONBOARDING.title,
          WRAP_UP.title,
          UNAVAILABLE
        ])
      ).toEqual([
        REVIEW.title,
        RETRO.title,
        PLANNING.title,
        DEMO.title,
        WRAP_UP.title,
        KICKOFF.title,
        ONBOARDING.title,
        UNAVAILABLE
      ])
    })

    it('goes back to the info of the room with « Back »', async () => {
      renderPane({ meetings: many })
      const section = await meetingsSection()
      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )

      fireEvent.click(await screen.findByRole('button', { name: 'Back' }))

      expect(await meetingsSection()).toBeTruthy()
      expect(screen.getByTestId('info-search')).toBeTruthy()
    })

    async function openActionsInView(title: string): Promise<HTMLElement> {
      const section = await meetingsSection()
      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )
      await screen.findByRole('button', { name: 'Back' })
      fireEvent.click(
        await screen.findByRole('button', { name: actionsOf(title) })
      )
      return screen.findByRole('menu')
    }

    it('offers « Share in the room » and « Remove » to a member allowed', async () => {
      renderPane({ canChange: true, meetings: many })

      const menu = await openActionsInView(DEMO.title)

      expect(within(menu).getByRole('menuitem', { name: SHARE })).toBeTruthy()
      expect(within(menu).getByRole('menuitem', { name: REMOVE })).toBeTruthy()
    })

    it('offers neither « Share in the room » nor « Remove » to a member who may not change them', async () => {
      renderPane({ canChange: false, meetings: many })

      const menu = await openActionsInView(DEMO.title)

      expect(
        within(menu).getByRole('menuitem', { name: SEE_IN_CALENDAR })
      ).toBeTruthy()
      expect(within(menu).queryByRole('menuitem', { name: SHARE })).toBeNull()
      expect(within(menu).queryByRole('menuitem', { name: REMOVE })).toBeNull()
    })
  })

  describe('« Associate a meeting »', () => {
    async function openForm(
      scheduler: InMemoryMeetingScheduler
    ): Promise<void> {
      const section = await meetingsSection()
      fireEvent.click(
        within(section).getByRole('button', { name: ASSOCIATE }),
        { detail: 1 }
      )
      fireEvent.click(
        await screen.findByRole('menuitem', { name: NEW_MEETING }),
        {
          detail: 1
        }
      )
      await screen.findByRole('dialog')
      await waitFor(() => {
        expect(scheduler.scheduled).toHaveLength(1)
      })
    }

    it('opens the form of Twake Calendar, in a dialog of Chat', async () => {
      const { scheduler } = renderPane()

      await openForm(scheduler)

      const [asked] = scheduler.scheduled
      expect(
        screen.getByRole('dialog').contains(asked?.container ?? null)
      ).toBe(true)
    })

    it('sends the meeting created to the room as its card, and associates it', async () => {
      const { scheduler, repository, analytics } = renderPane()
      await openForm(scheduler)

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create(CREATED)
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      const section = await meetingsSection()
      expect(await within(section).findByText(CREATED.title)).toBeTruthy()
      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([CREATED.title])
      })
      const meetings = await repository.fetchRoomMeetings(ROOM)
      expect(meetings.meetings.map(entry => entry.meeting?.title)).toEqual([
        CREATED.title
      ])
      expect(tracked(analytics, 'meeting_associated')).toEqual([
        expect.objectContaining({ roomId: ROOM, source: 'new' })
      ])
    })

    it('sends and associates nothing when the form is closed without saving', async () => {
      const { scheduler, repository, analytics } = renderPane()
      await openForm(scheduler)

      await fromCalendar(() => {
        scheduler.cancel()
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      await settle()
      expect(await cardTitles(repository)).toEqual([])
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
      expect(tracked(analytics, 'meeting_associated')).toEqual([])
      const section = await meetingsSection()
      expect(
        within(section).getByRole('button', { name: ASSOCIATE })
      ).toBeTruthy()
    })

    it('says so when the meeting could not be sent to the room', async () => {
      const { scheduler, repository, analytics } = renderPane()
      await openForm(scheduler)
      repository.failSendingWith('request_failed')

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create(CREATED)
      })

      expect(await screen.findByRole('alert')).toBeTruthy()
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
      expect(tracked(analytics, 'meeting_associate_failed')).toEqual([
        expect.objectContaining({ roomId: ROOM })
      ])
    })
  })

  describe('« Pick from my calendar »', () => {
    const DAILY = {
      ...CREATED,
      uid: 'uid-daily',
      title: 'Daily stand-up',
      start: '2026-06-01T09:00:00Z',
      end: '2026-06-01T10:00:00Z',
      recurrence: {
        rrule: 'FREQ=DAILY',
        exdates: [],
        overrides: []
      }
    }

    async function openMenu(): Promise<HTMLElement> {
      const section = await meetingsSection()
      fireEvent.click(
        within(section).getByRole('button', { name: ASSOCIATE }),
        { detail: 1 }
      )
      return screen.findByRole('menu')
    }

    async function openPicker(
      scheduler: InMemoryMeetingScheduler
    ): Promise<void> {
      const menu = await openMenu()
      fireEvent.click(within(menu).getByRole('menuitem', { name: PICK }), {
        detail: 1
      })
      await screen.findByRole('dialog')
      await waitFor(() => {
        expect(scheduler.picked).toHaveLength(1)
      })
    }

    it('offers « Pick from my calendar » and « New meeting » under « Associate a meeting »', async () => {
      const { scheduler } = renderPane()

      const menu = await openMenu()

      expect(within(menu).getByRole('menuitem', { name: PICK })).toBeTruthy()
      expect(
        within(menu).getByRole('menuitem', { name: NEW_MEETING })
      ).toBeTruthy()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(scheduler.picked).toEqual([])
      expect(scheduler.scheduled).toEqual([])
    })

    it('names the two choices in French', async () => {
      renderPane({ lang: 'fr' })
      const section = await meetingsSection('Réunions')

      fireEvent.click(
        within(section).getByRole('button', { name: 'Associer une réunion' }),
        { detail: 1 }
      )

      const menu = await screen.findByRole('menu')
      expect(
        within(menu).getByRole('menuitem', {
          name: 'Choisir dans mon calendrier'
        })
      ).toBeTruthy()
      expect(
        within(menu).getByRole('menuitem', { name: 'Nouvelle réunion' })
      ).toBeTruthy()
    })

    it('shows the intent of Calendar in a dialog of Chat, and not the form of a new event', async () => {
      const { scheduler } = renderPane()

      await openPicker(scheduler)

      const [asked] = scheduler.picked
      expect(
        screen.getByRole('dialog').contains(asked?.container ?? null)
      ).toBe(true)
      expect(scheduler.scheduled).toEqual([])
      expect(screen.getByTestId('meeting-dialog')).toBeTruthy()
      expect(screen.queryByTestId('meeting-skeleton')).toBeNull()
    })

    it('sends the event picked to the room as its card, and associates it', async () => {
      const { scheduler, repository, analytics } = renderPane()
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create(CREATED)
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      const section = await meetingsSection()
      expect(await within(section).findByText(CREATED.title)).toBeTruthy()
      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([CREATED.title])
      })
      const meetings = await repository.fetchRoomMeetings(ROOM)
      expect(meetings.meetings.map(entry => entry.meeting?.title)).toEqual([
        CREATED.title
      ])
      expect(tracked(analytics, 'meeting_associated')).toEqual([
        expect.objectContaining({ roomId: ROOM, source: 'picked' })
      ])
    })

    it('sends the attendees by their Matrix id, never by their address', async () => {
      const { scheduler, repository } = renderPane()
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.create(CREATED)
      })

      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([CREATED.title])
      })
      const card = (await repository.fetchRoomMessages(ROOM)).find(
        message => message.calendarEvent
      )
      expect(JSON.stringify(card)).not.toContain('me@twake.test')
      const { meetings } = await repository.fetchRoomMeetings(ROOM)
      expect(JSON.stringify(meetings)).not.toContain('me@twake.test')
    })

    it('sends a series with its recurrence, and associates it', async () => {
      const { scheduler, repository } = renderPane()
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.create(DAILY)
      })

      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([DAILY.title])
      })
      const card = (await repository.fetchRoomMessages(ROOM)).find(
        message => message.calendarEvent
      )
      expect(card?.calendarEvent?.recurrence).toEqual(DAILY.recurrence)
      const { meetings } = await repository.fetchRoomMeetings(ROOM)
      expect(meetings[0]?.meeting?.recurrence).toEqual(DAILY.recurrence)
    })

    describe('the text sent for a series', () => {
      beforeEach(() => {
        clockAt('2026-11-25T12:00:00Z')
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      const textSent = async (
        repository: InMemoryChatRepository
      ): Promise<string> => {
        await waitFor(() => {
          expect(repository.sentMessages).toHaveLength(1)
        })
        return repository.sentMessages[0]?.text ?? ''
      }

      it('gives the day and the hours of its next occurrence, not those of its master', async () => {
        const { scheduler, repository } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.create(DAILY)
        })

        const text = await textSent(repository)
        expect(text).toContain(DAILY.title)
        expect(text).toContain('November')
        expect(text).toMatch(/\b26\b/)
        expect(text).toMatch(/\b11:00/)
        expect(text).toMatch(/GMT\+1\b/)
        expect(text).not.toContain('June')
      })

      it('keeps the start of its master and its recurrence in the meeting of the card', async () => {
        const { scheduler, repository } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.create(DAILY)
        })

        await textSent(repository)
        const card = (await repository.fetchRoomMessages(ROOM)).find(
          message => message.calendarEvent
        )
        expect(card?.calendarEvent?.start).toBe(DAILY.start)
        expect(card?.calendarEvent?.end).toBe(DAILY.end)
        expect(card?.calendarEvent?.recurrence).toEqual(DAILY.recurrence)
      })

      it('gives the dates of its master when the series is already over', async () => {
        const { scheduler, repository } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.create({
            ...DAILY,
            recurrence: {
              rrule: 'FREQ=DAILY;COUNT=3',
              exdates: [],
              overrides: []
            }
          })
        })

        const text = await textSent(repository)
        expect(text).toContain('June')
        expect(text).not.toContain('November')
      })

      it('gives the dates of a one-off, as before', async () => {
        const { scheduler, repository } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.create(CREATED)
        })

        const text = await textSent(repository)
        expect(text).toContain('February')
        expect(text).toMatch(/\b2\b/)
      })
    })

    describe('the focus', () => {
      const associateButton = async (): Promise<HTMLElement> =>
        within(await meetingsSection()).getByRole('button', {
          name: ASSOCIATE
        })

      const expectFocusOnAssociate = async (): Promise<void> => {
        const button = await associateButton()
        await waitFor(() => {
          expect(document.activeElement).toBe(button)
        })
      }

      it('is back on « Associate a meeting » after the menu is closed with Escape', async () => {
        renderPane()
        const menu = await openMenu()

        fireEvent.keyDown(menu, { key: 'Escape' })

        await waitFor(() => {
          expect(screen.queryByRole('menu')).toBeNull()
        })
        await expectFocusOnAssociate()
      })

      it('is back on « Associate a meeting » after the picker is closed without choosing', async () => {
        const { scheduler } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.cancel()
        })

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBeNull()
        })
        await expectFocusOnAssociate()
      })

      it('is back on « Associate a meeting » after « New meeting » is closed', async () => {
        const { scheduler } = renderPane()
        const menu = await openMenu()
        fireEvent.click(
          within(menu).getByRole('menuitem', { name: NEW_MEETING }),
          { detail: 1 }
        )
        await screen.findByRole('dialog')
        await waitFor(() => {
          expect(scheduler.scheduled).toHaveLength(1)
        })

        await fromCalendar(() => {
          scheduler.cancel()
        })

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBeNull()
        })
        await expectFocusOnAssociate()
      })

      it('is back on « Associate a meeting » after a pick that failed', async () => {
        const { scheduler } = renderPane()
        await openPicker(scheduler)

        await fromCalendar(() => {
          scheduler.fail('no service for PICK')
        })

        expect(await screen.findByRole('alert')).toBeTruthy()
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBeNull()
        })
        await expectFocusOnAssociate()
      })
    })

    it('sends and associates nothing, and says nothing, when closed without choosing', async () => {
      const { scheduler, repository, analytics } = renderPane()
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.cancel()
      })

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      await settle()
      expect(await cardTitles(repository)).toEqual([])
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
      expect(tracked(analytics, 'meeting_associated')).toEqual([])
      expect(tracked(analytics, 'meeting_associate_failed')).toEqual([])
      expect(screen.queryByRole('alert')).toBeNull()
      const section = await meetingsSection()
      expect(
        within(section).getByRole('button', { name: ASSOCIATE })
      ).toBeTruthy()
    })

    it('closes the dialog, says so in a toast and sends nothing when the intent fails, and opens no tab of Calendar', async () => {
      const tabs = stubTabs()
      const { scheduler, repository } = renderPane()
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.fail('no service for PICK')
      })

      expect(await screen.findByRole('alert')).toBeTruthy()
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      await settle()
      expect(await cardTitles(repository)).toEqual([])
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
      expect(tabs.opened()).toEqual([])
      expect(screen.queryByTestId('meeting-tab-refused')).toBeNull()
      const section = await meetingsSection()
      expect(
        within(section).getByRole('button', { name: ASSOCIATE })
      ).toBeTruthy()
    })

    it('says in a toast that the meeting is already in the room, and sends and associates nothing', async () => {
      const { scheduler, repository, analytics } = renderPane({
        meetings: [associated('r', REVIEW)]
      })
      await openPicker(scheduler)

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create({ ...CREATED, uid: REVIEW.uid, title: 'Same event' })
      })

      const toast = await screen.findByTestId('meeting-already-associated')
      expect(toast.textContent).toMatch(/already/i)
      expect(toast.textContent).not.toMatch(/failed/i)
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      await settle()
      expect(await cardTitles(repository)).toEqual([])
      expect(
        (await repository.fetchRoomMeetings(ROOM)).meetings.map(
          entry => entry.meeting?.title
        )
      ).toEqual([REVIEW.title])
      expect(tracked(analytics, 'meeting_associated')).toEqual([])
      expect(tracked(analytics, 'meeting_associate_failed')).toEqual([])
    })

    it('says a failure, not « already in the room », when the meetings of the room cannot be read', async () => {
      const { scheduler, repository } = renderPane()
      await openPicker(scheduler)
      jest
        .spyOn(repository, 'fetchRoomMeetings')
        .mockRejectedValueOnce(new Error('offline'))

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create(CREATED)
      })

      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(screen.queryByTestId('meeting-already-associated')).toBeNull()
      await settle()
      expect(await cardTitles(repository)).toEqual([])
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
    })

    it('still associates a new event after one that was already in the room', async () => {
      const { scheduler, repository } = renderPane({
        meetings: [associated('r', REVIEW)]
      })
      await openPicker(scheduler)
      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create({ ...CREATED, uid: REVIEW.uid })
      })
      await screen.findByTestId('meeting-already-associated')
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      const menu = await openMenu()
      fireEvent.click(within(menu).getByRole('menuitem', { name: PICK }), {
        detail: 1
      })
      await screen.findByRole('dialog')
      await waitFor(() => {
        expect(scheduler.picked).toHaveLength(2)
      })
      await fromCalendar(() => {
        scheduler.ready()
        scheduler.create(CREATED)
      })

      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([CREATED.title])
      })
    })

    it('still opens the form of a new event after a pick that failed', async () => {
      const { scheduler } = renderPane()
      await openPicker(scheduler)
      await fromCalendar(() => {
        scheduler.fail('no service for PICK')
      })
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      const menu = await openMenu()
      fireEvent.click(
        within(menu).getByRole('menuitem', { name: NEW_MEETING }),
        { detail: 1 }
      )

      await screen.findByRole('dialog')
      await waitFor(() => {
        expect(scheduler.scheduled).toHaveLength(1)
      })
    })

    describe('when not signed in to the Twake SSO', () => {
      it('signs in first, within the click, then shows the intent', async () => {
        const scheduler = new InMemoryMeetingScheduler({ isSignedIn: false })
        renderPane({ scheduler })
        const menu = await openMenu()

        fireEvent.click(within(menu).getByRole('menuitem', { name: PICK }), {
          detail: 1
        })

        expect(scheduler.signInCount).toBe(1)
        await screen.findByRole('dialog')
        await waitFor(() => {
          expect(scheduler.picked).toHaveLength(1)
        })
      })

      it.each([
        ['is refused', 'fails'],
        ['ends with no session', 'staysSignedOut']
      ] as const)(
        'shows no intent and opens no tab of Calendar when the sign-in %s',
        async (_case, signIn) => {
          const tabs = stubTabs()
          const scheduler = new InMemoryMeetingScheduler({
            isSignedIn: false,
            signIn
          })
          const { repository } = renderPane({ scheduler })
          const menu = await openMenu()

          fireEvent.click(within(menu).getByRole('menuitem', { name: PICK }), {
            detail: 1
          })
          await settle()

          expect(scheduler.picked).toEqual([])
          expect(screen.queryByRole('dialog')).toBeNull()
          expect(tabs.opened()).toEqual([])
          expect(await cardTitles(repository)).toEqual([])
        }
      )
    })

    it('says so in a toast and opens nothing when the sign-in fails', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      const { repository } = renderPane({ scheduler })
      const menu = await openMenu()

      fireEvent.click(within(menu).getByRole('menuitem', { name: PICK }), {
        detail: 1
      })

      expect(await screen.findByRole('alert')).toBeTruthy()
      await settle()
      expect(scheduler.picked).toEqual([])
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(tabs.opened()).toEqual([])
      expect(await cardTitles(repository)).toEqual([])
      expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
    })

    it('offers it to nobody who may not change the meetings', async () => {
      renderPane({ canChange: false, meetings: [associated('a', REVIEW)] })

      const section = await meetingsSection()
      await settle()

      expect(
        within(section).queryByRole('button', { name: ASSOCIATE })
      ).toBeNull()
      expect(screen.queryByRole('menuitem', { name: PICK })).toBeNull()
    })
  })

  describe('a series among the meetings', () => {
    const NOW_SERIES = '2026-11-25T12:00:00Z'
    const DAILY = meeting(
      'Daily stand-up',
      '2026-06-01T09:00:00Z',
      '2026-06-01T10:00:00Z',
      {
        timeZone: 'UTC',
        videoConferenceUrl: VIDEO,
        recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
      }
    )
    const OVER = meeting(
      'Quarterly',
      '2026-06-01T09:00:00Z',
      '2026-06-01T10:00:00Z',
      {
        timeZone: 'UTC',
        recurrence: { rrule: 'FREQ=DAILY;COUNT=3', exdates: [], overrides: [] }
      }
    )
    const EARLY = meeting(
      'Early call',
      '2026-11-26T08:00:00Z',
      '2026-11-26T08:30:00Z'
    )
    const LATE = meeting(
      'Late call',
      '2026-11-27T10:00:00Z',
      '2026-11-27T11:00:00Z'
    )

    beforeEach(() => {
      clockAt(NOW_SERIES)
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('gives a series the tile, the date and the hours of its next occurrence, not those of its master, and no recurrence label', async () => {
      renderPane({ meetings: [associated('d', DAILY)] })

      const section = await meetingsSection()
      const title = await within(section).findByText(DAILY.title)
      const row = title.closest('li') ?? section

      expect(within(row).queryByTestId('room-meeting-icon')).toBeNull()
      expect(within(row).getByText('26', { exact: true })).toBeTruthy()
      expect(within(row).getByText('Nov', { exact: true })).toBeTruthy()
      expect(row.textContent).toMatch(/Nov 26/)
      expect(row.textContent).toMatch(/9:00/)
      expect(row.textContent).toMatch(/10:00/)
      expect(row.textContent).not.toMatch(/Jun/)
      const rest = row.textContent.replace(DAILY.title, '')
      expect(rest).not.toMatch(/daily|weekly|monthly|yearly|repeat|recurr/i)
    })

    it('gives the day and hours of its next occurrence in the text of « Share in the room »', async () => {
      const { repository } = renderPane({ meetings: [associated('d', DAILY)] })
      const menu = await openActionsOf(DAILY.title)

      fireEvent.click(within(menu).getByRole('menuitem', { name: SHARE }))

      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      const text = repository.sentMessages[0]?.text ?? ''
      expect(text).toContain('November')
      expect(text).toMatch(/\b26\b/)
      expect(text).toMatch(/\b9:00/)
      expect(text).not.toContain('June')
      const sent = (await repository.fetchRoomMessages(ROOM)).find(
        message => message.calendarEvent
      )
      expect(sent?.calendarEvent?.start).toBe(DAILY.start)
      expect(sent?.calendarEvent?.recurrence).toEqual(DAILY.recurrence)
    })

    it('sorts it by its next occurrence among the other meetings', async () => {
      renderPane({
        meetings: [
          associated('l', LATE),
          associated('d', DAILY),
          associated('e', EARLY)
        ]
      })

      const section = await meetingsSection()
      await within(section).findByText(DAILY.title)

      expect(titlesIn(section, [EARLY.title, DAILY.title, LATE.title])).toEqual(
        [EARLY.title, DAILY.title, LATE.title]
      )
    })

    it('is « on » during an occurrence: « Join » is offered, and not between two', async () => {
      clockAt('2026-11-25T09:30:00Z')
      renderPane({ meetings: [associated('d', DAILY)] })
      const section = await meetingsSection()
      const title = await within(section).findByText(DAILY.title)
      const row = title.closest('li') ?? section

      expect(await within(row).findByRole('link', { name: JOIN })).toBeTruthy()
    })

    it('offers no « Join » between two occurrences', async () => {
      renderPane({ meetings: [associated('d', DAILY)] })
      const section = await meetingsSection()
      const title = await within(section).findByText(DAILY.title)
      await settle()
      const row = title.closest('li') ?? section

      expect(within(row).queryByRole('link', { name: JOIN })).toBeNull()
    })

    it('goes with the ended meetings, not the upcoming ones, once it is over', async () => {
      renderPane({
        meetings: [
          associated('o', OVER),
          associated('l', LATE),
          associated('d', DAILY),
          associated('e', EARLY)
        ]
      })
      const section = await meetingsSection()
      await within(section).findByText(EARLY.title)

      expect(within(section).queryByText(OVER.title)).toBeNull()

      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )
      await screen.findByRole('button', { name: 'Back' })
      expect(
        titlesIn(screen.getByTestId('info-panel'), [
          EARLY.title,
          DAILY.title,
          LATE.title,
          OVER.title
        ])
      ).toEqual([EARLY.title, DAILY.title, LATE.title, OVER.title])
    })
  })

  describe('« Join » while a meeting is on', () => {
    const NOW = '2099-01-04T10:30:00Z'
    const STANDUP = meeting(
      'Stand-up',
      '2099-01-04T10:00:00Z',
      '2099-01-04T11:00:00Z',
      { videoConferenceUrl: VIDEO }
    )
    const LUNCH = meeting(
      'Lunch talk',
      '2099-01-04T12:00:00Z',
      '2099-01-04T13:00:00Z',
      { videoConferenceUrl: VIDEO }
    )
    const SYNC = meeting(
      'Sync',
      '2099-01-04T09:00:00Z',
      '2099-01-04T10:00:00Z',
      { videoConferenceUrl: VIDEO }
    )

    beforeEach(() => {
      clockAt(NOW)
      jest.mocked(openCallInTwakeSpace).mockReset()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    async function rowOf(
      container: HTMLElement,
      title: string
    ): Promise<HTMLElement> {
      const shown = await within(container).findByText(title)
      return shown.closest('li') ?? container
    }

    async function seeAll(): Promise<HTMLElement> {
      const section = await meetingsSection()
      fireEvent.click(
        await within(section).findByRole('button', { name: SEE_ALL })
      )
      await screen.findByRole('button', { name: 'Back' })
      return screen.getByTestId('info-panel')
    }

    it('offers « Join » on the meeting that is on, to its video conference in a tab', async () => {
      renderPane({
        meetings: [associated('s', STANDUP), associated('r', REVIEW)]
      })

      const row = await rowOf(await meetingsSection(), STANDUP.title)

      const join = await within(row).findByRole('link', { name: JOIN })
      expect(join.getAttribute('href')).toBe(VIDEO)
      expect(join.getAttribute('target')).toBe('_blank')
      expect(join.getAttribute('rel')).toContain('noopener')
    })

    it('keeps « Join » to the width of its label in the row', async () => {
      renderPane({
        meetings: [associated('s', STANDUP), associated('r', REVIEW)]
      })

      const row = await rowOf(await meetingsSection(), STANDUP.title)

      const join = await within(row).findByRole('link', { name: JOIN })
      expect(getComputedStyle(join).flexGrow).not.toBe('1')
    })

    it('offers « Join » from the very start of the meeting', async () => {
      clockAt(STANDUP.start)
      renderPane({ meetings: [associated('s', STANDUP)] })

      const row = await rowOf(await meetingsSection(), STANDUP.title)

      expect(await within(row).findByRole('link', { name: JOIN })).toBeTruthy()
    })

    it('joins inside Twake Space as « Join » of the card does', async () => {
      jest.mocked(openCallInTwakeSpace).mockReturnValue(true)
      renderPane({ meetings: [associated('s', STANDUP)] })
      const row = await rowOf(await meetingsSection(), STANDUP.title)

      const isFollowed = fireEvent.click(
        await within(row).findByRole('link', { name: JOIN })
      )

      expect(openCallInTwakeSpace).toHaveBeenCalledWith(VIDEO, MEET)
      expect(isFollowed).toBe(false)
    })

    it('opens the video conference in a tab off Twake Space', async () => {
      jest.mocked(openCallInTwakeSpace).mockReturnValue(false)
      renderPane({ meetings: [associated('s', STANDUP)] })
      const row = await rowOf(await meetingsSection(), STANDUP.title)

      const join = await within(row).findByRole('link', { name: JOIN })

      expect(fireEvent.click(join)).toBe(true)
    })

    it('names « Join » in the language of the reader, as the card', async () => {
      renderPane({ lang: 'fr', meetings: [associated('s', STANDUP)] })

      const section = await screen.findByTestId('room-meetings')
      const row = await rowOf(section, STANDUP.title)

      expect(
        (
          await within(row).findByRole('link', { name: 'Rejoindre' })
        ).getAttribute('href')
      ).toBe(VIDEO)
    })

    it('offers no « Join » on a meeting not started yet', async () => {
      renderPane({
        meetings: [associated('s', STANDUP), associated('l', LUNCH)]
      })
      const section = await meetingsSection()
      await within(section).findByRole('link', { name: JOIN })

      const row = await rowOf(section, LUNCH.title)

      expect(within(row).queryByRole('link', { name: JOIN })).toBeNull()
      expect(within(section).getAllByRole('link', { name: JOIN })).toHaveLength(
        1
      )
    })

    it('offers no « Join » on a meeting without a video conference', async () => {
      renderPane({
        meetings: [
          associated('s', { ...STANDUP, videoConferenceUrl: null }),
          associated('l', LUNCH)
        ]
      })
      const section = await meetingsSection()
      await rowOf(section, STANDUP.title)
      await settle()

      expect(within(section).queryByRole('link', { name: JOIN })).toBeNull()
    })

    it('offers no « Join » on a video conference that is not of Meet', async () => {
      renderPane({
        meetings: [
          associated('s', {
            ...STANDUP,
            videoConferenceUrl: 'https://meet.twake.test.evil.test/abc'
          })
        ]
      })
      const section = await meetingsSection()
      await rowOf(section, STANDUP.title)
      await settle()

      expect(within(section).queryByRole('link', { name: JOIN })).toBeNull()
    })

    describe('in « See all »', () => {
      const many = [
        associated('s', STANDUP),
        associated('y', SYNC),
        associated('l', LUNCH),
        associated('r', REVIEW),
        associated('t', RETRO),
        associated('p', PLANNING)
      ]

      it('offers « Join » on the meeting that is on', async () => {
        renderPane({ meetings: many })

        const row = await rowOf(await seeAll(), STANDUP.title)

        expect(
          (await within(row).findByRole('link', { name: JOIN })).getAttribute(
            'href'
          )
        ).toBe(VIDEO)
      })

      it('offers « Join » neither on a meeting over nor on one ahead', async () => {
        renderPane({ meetings: many })
        const view = await seeAll()
        await within(await rowOf(view, STANDUP.title)).findByRole('link', {
          name: JOIN
        })

        expect(
          within(await rowOf(view, SYNC.title)).queryByRole('link', {
            name: JOIN
          })
        ).toBeNull()
        expect(
          within(await rowOf(view, LUNCH.title)).queryByRole('link', {
            name: JOIN
          })
        ).toBeNull()
        expect(within(view).getAllByRole('link', { name: JOIN })).toHaveLength(
          1
        )
      })

      it('offers no « Join » once the meeting has ended, at its very end', async () => {
        clockAt(STANDUP.end)
        renderPane({ meetings: many })

        const view = await seeAll()
        await rowOf(view, STANDUP.title)
        await settle()

        expect(within(view).queryByRole('link', { name: JOIN })).toBeNull()
      })
    })
  })

  describe('the « … » of a meeting', () => {
    it('opens the meeting in Calendar by its link', async () => {
      renderPane({ meetings: [associated('r', REVIEW)] })

      const menu = await openActionsOf(REVIEW.title)

      expect(
        within(menu)
          .getByRole('menuitem', { name: SEE_IN_CALENDAR })
          .getAttribute('href')
      ).toBe(REVIEW.url)
    })

    it('offers no « See in your Calendar » for a meeting without a link', async () => {
      renderPane({
        meetings: [associated('r', { ...REVIEW, url: null })]
      })

      const menu = await openActionsOf(REVIEW.title)

      expect(
        within(menu).queryByRole('menuitem', { name: SEE_IN_CALENDAR })
      ).toBeNull()
      expect(within(menu).getByRole('menuitem', { name: REMOVE })).toBeTruthy()
    })

    it.each([
      ['another site', 'https://calendar.evil.test/events/uid-1'],
      [
        'a site named like it',
        'https://twake.test.evil.test/calendar/events/1'
      ],
      ['the same host without https', 'http://twake.test/calendar/events/1'],
      ['an address that is none', 'not an address']
    ])(
      'offers no « See in your Calendar » for a link to %s',
      async (_case, url) => {
        renderPane({ meetings: [associated('r', { ...REVIEW, url })] })

        const menu = await openActionsOf(REVIEW.title)

        expect(
          within(menu).queryByRole('menuitem', { name: SEE_IN_CALENDAR })
        ).toBeNull()
        expect(within(menu).getByRole('menuitem', { name: SHARE })).toBeTruthy()
      }
    )

    it.each([
      ['has no Twake Calendar', null],
      ['gives a broken address for Twake Calendar', 'not an address']
    ])(
      'offers no « See in your Calendar » where the deployment %s',
      async (_case, calendarUrl) => {
        renderPane({ calendarUrl, meetings: [associated('r', REVIEW)] })

        const menu = await openActionsOf(REVIEW.title)

        expect(
          within(menu).queryByRole('menuitem', { name: SEE_IN_CALENDAR })
        ).toBeNull()
        expect(within(menu).getByRole('menuitem', { name: SHARE })).toBeTruthy()
      }
    )

    it('sends the card of the meeting again with « Share in the room »', async () => {
      const { repository, analytics } = renderPane({
        meetings: [associated('r', REVIEW)]
      })
      const menu = await openActionsOf(REVIEW.title)

      fireEvent.click(within(menu).getByRole('menuitem', { name: SHARE }))

      await waitFor(async () => {
        expect(await cardTitles(repository)).toEqual([REVIEW.title])
      })
      expect(
        (await repository.fetchRoomMeetings(ROOM)).meetings.map(e => e.id)
      ).toEqual(['r'])
      expect(tracked(analytics, 'meeting_shared_again')).toEqual([
        expect.objectContaining({ roomId: ROOM })
      ])
    })

    it('takes the meeting out of the room with « Remove »', async () => {
      const { repository, analytics } = renderPane({
        meetings: [associated('r', REVIEW), associated('t', RETRO)]
      })
      const menu = await openActionsOf(REVIEW.title)

      fireEvent.click(within(menu).getByRole('menuitem', { name: REMOVE }))

      const section = await meetingsSection()
      await waitFor(() => {
        expect(within(section).queryByText(REVIEW.title)).toBeNull()
      })
      expect(within(section).getByText(RETRO.title)).toBeTruthy()
      expect(
        (await repository.fetchRoomMeetings(ROOM)).meetings.map(e => e.id)
      ).toEqual(['t'])
      expect(tracked(analytics, 'meeting_removed')).toEqual([
        expect.objectContaining({ roomId: ROOM })
      ])
    })

    it('offers no « Remove » to a member who may not change them', async () => {
      renderPane({ canChange: false, meetings: [associated('r', REVIEW)] })

      const menu = await openActionsOf(REVIEW.title)

      expect(
        within(menu).getByRole('menuitem', { name: SEE_IN_CALENDAR })
      ).toBeTruthy()
      expect(within(menu).queryByRole('menuitem', { name: REMOVE })).toBeNull()
    })

    it('still removes a meeting whose details cannot be read, and offers nothing else', async () => {
      const { repository } = renderPane({ meetings: [associated('x', null)] })
      const menu = await openActionsOf(UNAVAILABLE)

      expect(
        within(menu).queryByRole('menuitem', { name: SEE_IN_CALENDAR })
      ).toBeNull()
      expect(within(menu).queryByRole('menuitem', { name: SHARE })).toBeNull()
      fireEvent.click(within(menu).getByRole('menuitem', { name: REMOVE }))

      await waitFor(async () => {
        expect((await repository.fetchRoomMeetings(ROOM)).meetings).toEqual([])
      })
    })

    it('says so when the meeting could not be removed, and keeps it', async () => {
      const { repository } = renderPane({ meetings: [associated('r', REVIEW)] })
      const menu = await openActionsOf(REVIEW.title)
      repository.failSendingWith('request_failed')

      fireEvent.click(within(menu).getByRole('menuitem', { name: REMOVE }))

      expect(await screen.findByRole('alert')).toBeTruthy()
      const section = await meetingsSection()
      expect(within(section).getByText(REVIEW.title)).toBeTruthy()
    })
  })
})
