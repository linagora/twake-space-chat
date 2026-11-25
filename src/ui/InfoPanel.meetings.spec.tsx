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
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'

/*
 * The meetings associated with a room (lot 3 of « Meetings in Chat »,
 * Clément, 2026-11-20 and 2026-11-25), in the info pane of a channel or a
 * direct room, a section « Meetings » as the pinned messages are:
 * - the next three meetings not yet ended, the soonest first: a small tile
 *   of the date, the title, the hours;
 * - « See all » when there are more: a view of the pane, closed by « Back »;
 * - « Associate a meeting », for a member allowed to change them: the form
 *   of Twake Calendar (CREATE, as « Schedule a meeting »), the event created
 *   sent to the room as its card and associated;
 * - the « … » of a meeting: « See in your Calendar » (its link, none
 *   without), « Share in the room » (the card again), « Remove » (members
 *   allowed only);
 * - a meeting whose details cannot be read: « Details unavailable », still
 *   removable;
 * - no section when there is no meeting and the user may not associate one.
 */

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
// Twake Space is the other side of a frame: whether it takes a call is
// played here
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

/** Far ahead, so that none is ever ended when the spec runs (TZ is UTC). */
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

/** The event Calendar gives back once saved, in the form of « Associate ». */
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
  /** The user may send the state of the meetings; default: yes. */
  canChange?: boolean
  room?: Room
  /** The form of Calendar in Chat; null: no stack of the workplace. */
  scheduler?: InMemoryMeetingScheduler | null
  /** The Twake Calendar of the deployment; null: none. */
  calendarUrl?: string | null
  /** The Meet of the deployment; null: none. */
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
            {/* As the app: the changes of the account reach the screens */}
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
    // The tests that give none never read it
    scheduler: scheduler ?? new InMemoryMeetingScheduler()
  }
}

/** The tiles are drawn once the room and its rights are read. */
const paneShown = (): Promise<HTMLElement> => screen.findByTestId('info-search')

/** Lets what comes late (the meetings, the rights) come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

/** The section « Meetings » of the pane, once shown. */
async function meetingsSection(): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: SECTION })
  return screen.getByTestId('room-meetings')
}

/** The titles among `titles` the element shows, in the order it shows them. */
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

/** The « … » of a meeting of the section, open. */
async function openActionsOf(title: string): Promise<HTMLElement> {
  const section = await meetingsSection()
  fireEvent.click(
    await within(section).findByRole('button', { name: actionsOf(title) })
  )
  return screen.findByRole('menu')
}

const tracked = (analytics: InMemoryAnalytics, name: string): unknown[] =>
  analytics.events.filter(event => event.name === name)

/** What Calendar does, and what Chat does of it. */
const fromCalendar = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await Promise.resolve()
  })

/** The cards of meetings the timeline of the room holds, by title. */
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
      // Nothing to show, nothing to do: no section at all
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

    it('gives each meeting the day of its tile, its title and its hours', async () => {
      renderPane({ meetings: [associated('r', REVIEW)] })

      const section = await meetingsSection()
      const title = await within(section).findByText(REVIEW.title)
      const row = title.closest('li') ?? section

      expect(within(row).getByText('5', { exact: true })).toBeTruthy()
      expect(within(row).getByText('Jan', { exact: true })).toBeTruthy()
      // 10:00 – 11:00 UTC, the zone of the reader here, whatever the clock
      expect(row.textContent).toMatch(/10:00/)
      expect(row.textContent).toMatch(/11:00/)
    })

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

    // The rule of the plan: a card that failed to decrypt is read again when
    // its keys arrive; the repository then tells the screens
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
      // Every one, the one already ended too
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
      // The room state gives them in no order of time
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

    /** The « … » of a meeting of the view « See all », open. */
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
        expect.objectContaining({ roomId: ROOM })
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
      // The way to try again stays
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

  // The plan, lot 3: « Join » while one is on (start ≤ now < end), with its
  // video conference, as « Join » of its card in the timeline
  describe('« Join » while a meeting is on', () => {
    /** Today, 10:30 UTC: Stand-up is on, Lunch is ahead, Sync is over. */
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

    beforeEach(() => {
      clockAt(NOW)
      jest.mocked(openCallInTwakeSpace).mockReset()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    /** The row of a meeting, by its title, once shown in `container`. */
    async function rowOf(
      container: HTMLElement,
      title: string
    ): Promise<HTMLElement> {
      const shown = await within(container).findByText(title)
      return shown.closest('li') ?? container
    }

    /** The view « See all », open, with all of `meetings`. */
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
      // Twake Space opens its call window: no tab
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
      // The one that is on has it: one « Join » in the section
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

    // As the card: « Join » vouches for a link of the Meet of the deployment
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

    // « See in your Calendar » vouches for the link: a page of the Calendar
    // of the deployment only
    it.each([
      ['another site', 'https://calendar.evil.test/events/uid-1'],
      [
        'a site named like it',
        'https://twake.test.evil.test/calendar/events/1'
      ],
      ['the same host without https', 'http://twake.test/calendar/events/1']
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

    // A broken address in the configuration must not break the pane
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
      // Still one association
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
