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
import { ACCESSIBLE_THEME } from '@/app/theme'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { linkTo, stubTabs } from '@/test/stubTabs'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

/*
 * « Schedule a meeting » in the « + » of the composer (Clément, 2026-11-07):
 * the form of Twake Calendar in a dialog of Chat, the other members invited,
 * and the room told of the meeting once created. Since 2026-11-11 the form
 * is a cozy-stack intent (`CREATE io.cozy.calendar.events`, as the composer
 * of Twake Mail, D65), behind the port `MeetingScheduler`: here its fake,
 * Calendar's side played by the test.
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

const ME = '@me:twake.test'
const BOB = '@bob:twake.test'
const STRANGER = '@stranger:twake.test'
const BOT = '@bot_me:twake.test'
const ROOM = '!room:twake.test'
const CALENDAR = 'https://twake.test/calendar'
/** The page of Calendar for a new event, Bob invited: where a tab goes. */
const TAB = `${CALENDAR}/newEvent?attendee=bob%40twake.test`

const SCHEDULE = 'Schedule a meeting'
const UNAVAILABLE = 'Twake Calendar could not open here.'

const bob: Contact = {
  userId: BOB,
  displayName: 'Bob',
  firstName: null,
  lastName: null,
  emails: ['bob@twake.test'],
  phones: [],
  avatarUrl: null
}

const member = (userId: string, isBot = false): RoomMemberDetail => ({
  userId,
  name: userId,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

const info: RoomInfo = {
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 4,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

/** The event Calendar gives back once saved. */
const MEETING = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  // Every attendee, the organizer too (contract of 2026-11-20)
  attendees: [
    { email: 'me@twake.test', name: 'Me' },
    { email: 'bob@twake.test', name: 'Bob' }
  ]
}

interface Seed {
  /** The Calendar of the deployment; null: none. */
  calendarUrl?: string | null
  /** The form of Calendar in Chat; null: no stack of the workplace. */
  scheduler?: InMemoryMeetingScheduler | null
  /** The members are read by this; default: the room as it is. */
  fetchMembers?: () => Promise<readonly RoomMemberDetail[]>
  /** The homeserver has no ToM: no address book at all. */
  hasNoDirectory?: boolean
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  directory: InMemoryDirectory
  scheduler: InMemoryMeetingScheduler
}

/** The pane of a room of four: me, Bob, a stranger to the book and a bot. */
function renderPane(seed: Seed = {}): Pane {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [info],
    messages: { [ROOM]: [aMessage()] }
  })
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.members.set(ROOM, [
    member(ME),
    member(BOB),
    member(STRANGER),
    member(BOT, true)
  ])
  if (seed.fetchMembers) roomManagement.fetchMembers = seed.fetchMembers
  const analytics = new InMemoryAnalytics()
  const directory = new InMemoryDirectory({ contacts: [bob] })
  const scheduler =
    seed.scheduler === undefined
      ? new InMemoryMeetingScheduler()
      : seed.scheduler
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    ...(seed.hasNoDirectory ? {} : { directory }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(scheduler ? { meetingScheduler: scheduler } : {})
  })
  const calendarUrl =
    seed.calendarUrl === undefined ? CALENDAR : seed.calendarUrl
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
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
              <ChatPane
                roomId={ROOM}
                isInfoOpen={false}
                onToggleInfo={() => undefined}
                onSearch={() => undefined}
                onOpenThread={() => undefined}
                onOpenProfile={() => undefined}
                focusEventId={null}
                isListFolded={false}
                onToggleList={() => undefined}
                isEmbedded={false}
              />
            )}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return {
    repository,
    analytics,
    directory,
    // The tests that give none never read it
    scheduler: scheduler ?? new InMemoryMeetingScheduler()
  }
}

const meetingItem = (): HTMLElement | null =>
  screen.queryByTestId('composer-meeting')

/** The « + » of the composer, open. */
async function openAttachMenu(): Promise<void> {
  fireEvent.click(await screen.findByTestId('composer-attach'))
}

/** « Schedule a meeting », chosen by a pointer (detail 1, not the keyboard). */
async function chooseScheduleMeeting(): Promise<void> {
  await openAttachMenu()
  fireEvent.click(await screen.findByTestId('composer-meeting'), {
    detail: 1
  })
}

/**
 * « Schedule a meeting », chosen: the dialog, and the form of Calendar asked
 * for, shown in it, with the attendees read.
 */
async function openMeetingForm(scheduler: InMemoryMeetingScheduler): Promise<{
  dialog: HTMLElement
  attendees: readonly string[]
}> {
  // A second opening: the form asked for is the new one, not the last one
  const before = scheduler.scheduled.length
  await chooseScheduleMeeting()
  const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
  const asked = await waitFor(() => {
    const last = scheduler.scheduled.at(before)
    if (!last) throw new Error('No form of Calendar asked for yet')
    return last
  })
  // Calendar shows in the dialog, nowhere else
  expect(dialog.contains(asked.container)).toBe(true)
  return { dialog, attendees: asked.draft.attendees }
}

/** What Calendar does, and what Chat does of it. */
const fromCalendar = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await Promise.resolve()
  })

const isClosed = async (): Promise<void> => {
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: SCHEDULE })).toBeNull()
  })
}

/**
 * The end of the form, tracked with the people it invited: Bob by his
 * address, the stranger without one (coordinator, 2026-11-07: the counts go
 * on `meeting_form_closed`, every outcome).
 */
const closedWith = (outcome: string): unknown =>
  expect.objectContaining({
    name: 'meeting_form_closed',
    outcome,
    attendeeCount: 1,
    missingCount: 1
  })

/** The outcomes of every `meeting_form_closed` tracked, in order. */
const closings = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.flatMap(event =>
    event.name === 'meeting_form_closed' ? [event.outcome] : []
  )

/** The events of the form tracked, by name, in order. */
const formEvents = (analytics: InMemoryAnalytics): string[] =>
  analytics.events.flatMap(event =>
    event.name.startsWith('meeting_form') ? [event.name] : []
  )

/** A click beside the dialog, on its backdrop. */
function clickBeside(): void {
  const beside = screen
    .getByTestId('meeting-dialog')
    .querySelector('.MuiDialog-container')
  if (!beside) throw new Error('No backdrop')
  fireEvent.mouseDown(beside)
  fireEvent.click(beside)
}

/** Lets a late message, tab or event, if any, come before counting. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

describe('Schedule a meeting from the composer', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })) as never
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  describe('the « + » of the composer', () => {
    it('offers to schedule a meeting with Twake Calendar', async () => {
      renderPane()

      await openAttachMenu()

      expect(await screen.findByTestId('composer-meeting')).toBeTruthy()
    })

    it('offers nothing without Twake Calendar', async () => {
      renderPane({ calendarUrl: null })

      await openAttachMenu()

      expect(meetingItem()).toBeNull()
    })

    it('offers nothing without Twake Calendar, even with the stack of the workplace', async () => {
      renderPane({
        calendarUrl: null,
        scheduler: new InMemoryMeetingScheduler()
      })

      await openAttachMenu()

      expect(meetingItem()).toBeNull()
    })
  })

  describe('without the stack of the workplace', () => {
    it('still offers to schedule a meeting', async () => {
      renderPane({ scheduler: null })

      await openAttachMenu()

      expect(await screen.findByTestId('composer-meeting')).toBeTruthy()
    })

    it('opens the form of Calendar in a tab, the other people invited', async () => {
      const tabs = stubTabs()
      const { repository, analytics } = renderPane({ scheduler: null })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      await isClosed()
      expect(repository.sentMessages).toEqual([])
      expect(analytics.events).toContainEqual({
        name: 'meeting_form_opened',
        input: 'pointer'
      })
    })

    it('gives a link to the form when the browser refuses the tab', async () => {
      stubTabs(true)
      renderPane({ scheduler: null })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(linkTo(TAB)).toBe(true)
      })
    })
  })

  // Not signed in to the Twake SSO in this page (inside Twake Space, before
  // Drive or the Scribe signed the frame in): Chat signs in as the Drive
  // picker does, hidden frame then popup, and opens the form once signed in
  // (Clément, 2026-11-11, « Se connecter comme Drive »)
  describe('with the stack of the workplace, not signed in to the Twake SSO', () => {
    it('signs in, then opens the form of Calendar in the dialog, the other people invited', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({ isSignedIn: false })
      const { analytics } = renderPane({ scheduler })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(scheduler.signInCount).toBe(1)
      })
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
      await waitFor(() => {
        expect(scheduler.scheduled).toHaveLength(1)
      })
      // Calendar shows in the dialog, nowhere else
      expect(dialog.contains(scheduler.scheduled[0]?.container ?? null)).toBe(
        true
      )
      expect(scheduler.scheduled[0]?.draft.attendees).toEqual([
        'bob@twake.test'
      ])
      expect(tabs.opened()).toEqual([])
      expect(
        analytics.events.filter(event => event.name === 'meeting_form_opened')
      ).toEqual([{ name: 'meeting_form_opened', input: 'pointer' }])
    })

    it('asks for the sign-in within the click, so that the browser lets its popup open', async () => {
      stubTabs()
      const scheduler = new InMemoryMeetingScheduler({ isSignedIn: false })
      renderPane({ scheduler })
      await openAttachMenu()
      const item = await screen.findByTestId('composer-meeting')

      fireEvent.click(item, { detail: 1 })

      // Nothing awaited since the click: a popup opened later is blocked
      expect(scheduler.signInCount).toBe(1)
    })

    it('opens the form of Calendar in a tab when the sign-in fails', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      const { analytics, repository } = renderPane({ scheduler })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(scheduler.signInCount).toBe(1)
      expect(scheduler.scheduled).toEqual([])
      await isClosed()
      expect(repository.sentMessages).toEqual([])
      expect(formEvents(analytics)).toEqual(['meeting_form_opened'])
    })

    it('gives a link to the form when the sign-in fails and the browser refuses the tab', async () => {
      stubTabs(true)
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      renderPane({ scheduler })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(linkTo(TAB)).toBe(true)
      })
      expect(scheduler.signInCount).toBe(1)
    })

    it('opens the form of Calendar in a tab when still not signed in after the sign-in', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'staysSignedOut'
      })
      const { analytics } = renderPane({ scheduler })

      await chooseScheduleMeeting()

      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(scheduler.signInCount).toBe(1)
      expect(scheduler.scheduled).toEqual([])
      await isClosed()
      expect(formEvents(analytics)).toEqual(['meeting_form_opened'])
    })

    it('signs in again at the next click after a failed sign-in, the form opened then', async () => {
      const tabs = stubTabs()
      const scheduler = new InMemoryMeetingScheduler({
        isSignedIn: false,
        signIn: 'fails'
      })
      renderPane({ scheduler })
      await chooseScheduleMeeting()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })

      // The popup, blocked the first time, opens at the second click
      scheduler.signInOutcome = 'signsIn'
      const { attendees } = await openMeetingForm(scheduler)

      expect(scheduler.signInCount).toBe(2)
      expect(attendees).toEqual(['bob@twake.test'])
      expect(tabs.opened()).toEqual([TAB])
    })
  })

  describe('with the stack of the workplace, already signed in', () => {
    it('opens the form at once, never asking for the sign-in', async () => {
      const scheduler = new InMemoryMeetingScheduler({ isSignedIn: true })
      renderPane({ scheduler })

      const { attendees } = await openMeetingForm(scheduler)

      expect(attendees).toEqual(['bob@twake.test'])
      expect(scheduler.signInCount).toBe(0)
    })
  })

  describe('the dialog', () => {
    it('opens the form of Calendar with the other people of the room invited', async () => {
      const { analytics, scheduler } = renderPane()

      const { attendees } = await openMeetingForm(scheduler)

      // Bob by his address; the stranger has none, the bot is nobody to invite
      expect(attendees).toEqual(['bob@twake.test'])
      expect(scheduler.scheduled).toHaveLength(1)
      // Tracked at the click, before the members are read: no counts there
      // (coordinator, 2026-11-07), they go on `meeting_form_closed`
      expect(analytics.events).toContainEqual({
        name: 'meeting_form_opened',
        input: 'pointer'
      })
    })

    it('shows it is loading while the members are read, Calendar asked only after', async () => {
      let answer: (members: readonly RoomMemberDetail[]) => void = () =>
        undefined
      const { scheduler } = renderPane({
        fetchMembers: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })

      await chooseScheduleMeeting()
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })

      // The members of the room before the form, never an empty one first
      await waitFor(() => {
        within(dialog).getByRole('progressbar')
      })
      expect(scheduler.scheduled).toEqual([])
      act(() => {
        answer([member(ME), member(BOB)])
      })
      await waitFor(() => {
        expect(scheduler.scheduled.map(form => form.draft)).toEqual([
          { attendees: ['bob@twake.test'] }
        ])
      })
    })

    // Twake Calendar takes a while to show: a skeleton, not a blank dialog
    // (Clément, 2026-12-14, as the Drive picker)
    describe('its skeleton', () => {
      const busy = (): string | null =>
        screen.getByTestId('meeting-picker').getAttribute('aria-busy')

      // « It should be a skeleton on everything, not just that small part »
      // (Clément, 2026-12-14): grey shapes, none of the words of the form
      const expectNoWordOfTheForm = (dialog: HTMLElement): void => {
        const skeleton = within(dialog).getByTestId('meeting-skeleton')
        expect(skeleton.textContent.trim()).toBe('')
        expect(skeleton.querySelectorAll('svg, img, button')).toHaveLength(0)
      }

      it('shows while the members are read, then until Calendar is ready', async () => {
        let answer: (members: readonly RoomMemberDetail[]) => void = () =>
          undefined
        const { scheduler } = renderPane({
          fetchMembers: () =>
            new Promise(resolve => {
              answer = resolve
            })
        })

        await chooseScheduleMeeting()
        const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
        expect(within(dialog).getByTestId('meeting-skeleton')).toBeTruthy()
        expect(busy()).toBe('true')
        expectNoWordOfTheForm(dialog)

        act(() => {
          answer([member(ME), member(BOB)])
        })
        await waitFor(() => {
          expect(scheduler.scheduled).toHaveLength(1)
        })
        expect(within(dialog).getByTestId('meeting-skeleton')).toBeTruthy()
        expect(busy()).toBe('true')
        expectNoWordOfTheForm(dialog)
        expect(
          within(dialog).getByRole('progressbar', { name: 'Loading…' })
        ).toBeTruthy()

        await fromCalendar(() => {
          scheduler.ready()
        })

        expect(within(dialog).queryByTestId('meeting-skeleton')).toBeNull()
        expect(busy()).toBeNull()
        expect(within(dialog).queryByRole('progressbar')).toBeNull()
      })

      it('has one close button while it loads, and it closes the dialog', async () => {
        const { scheduler } = renderPane()
        const { dialog } = await openMeetingForm(scheduler)

        const close = within(dialog).getAllByRole('button', { name: 'Close' })
        expect(close).toHaveLength(1)
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

        await isClosed()
        expect(scheduler.stopCount).toBeGreaterThan(0)
      })
    })

    it('opens an empty form when the members cannot be read', async () => {
      const { scheduler } = renderPane({
        fetchMembers: () => Promise.reject(new Error('down'))
      })

      const { attendees } = await openMeetingForm(scheduler)

      expect(attendees).toEqual([])
    })

    // Mutator on #1050 (2026-11-07): who the form invited, when nobody could be read
    it.each([
      ['the members', 'members'],
      ['the address book', 'book']
    ] as const)(
      'opens an empty form when %s cannot be read, and says it invited nobody',
      async (_case, failing) => {
        const { analytics, directory, scheduler } = renderPane(
          failing === 'members'
            ? { fetchMembers: () => Promise.reject(new Error('down')) }
            : {}
        )
        if (failing === 'book') {
          jest
            .spyOn(directory, 'fetchAddressBook')
            .mockRejectedValue(new Error('down'))
        }

        const { dialog, attendees } = await openMeetingForm(scheduler)
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

        expect(attendees).toEqual([])
        await isClosed()
        expect(analytics.events).toContainEqual({
          name: 'meeting_form_closed',
          outcome: 'cancelled',
          attendeeCount: 0,
          missingCount: 0
        })
      }
    )
  })

  describe('before Calendar shows its form', () => {
    it('closes by its close button, Calendar removed, nothing sent', async () => {
      const { repository, analytics, scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

      await isClosed()
      expect(scheduler.stopCount).toBeGreaterThan(0)
      expect(repository.sentMessages).toEqual([])
      expect(analytics.events).toContainEqual(closedWith('cancelled'))
    })

    it('closes with Escape, nothing sent', async () => {
      const { repository, scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)

      fireEvent.keyDown(dialog, { key: 'Escape' })

      await isClosed()
      expect(scheduler.stopCount).toBeGreaterThan(0)
      expect(repository.sentMessages).toEqual([])
    })

    it('closes by a click beside it', async () => {
      const { analytics, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      clickBeside()

      await isClosed()
      expect(closings(analytics)).toEqual(['cancelled'])
    })
  })

  describe('once Calendar shows its form', () => {
    it('keeps it: Escape and a click beside do nothing, only its own close ends it', async () => {
      const { repository, analytics, scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)
      await fromCalendar(() => {
        scheduler.ready()
      })

      // What is being written in the form is never lost by a stray key or click
      fireEvent.keyDown(dialog, { key: 'Escape' })
      clickBeside()
      await settle()

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(scheduler.stopCount).toBe(0)
      expect(closings(analytics)).toEqual([])
      expect(repository.sentMessages).toEqual([])
    })

    it('hides its own close button when Calendar draws its own', async () => {
      const { scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy()

      await fromCalendar(() => {
        scheduler.ready()
        scheduler.hideCross()
      })

      expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()
    })
  })

  describe('when the meeting is created in Calendar', () => {
    it('closes the dialog and tells the room of the meeting', async () => {
      const { repository, analytics, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })

      await isClosed()
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      const [sent] = repository.sentMessages
      // A plain message of the room, its text made in meetingMessage.spec.ts
      expect(sent).toMatchObject({
        roomId: ROOM,
        replyToId: null,
        command: null,
        isEmote: false
      })
      expect(sent?.text).toContain('Sprint review')
      // In the language of the user, at the hour of the zone of the meeting,
      // named (09:00Z is 10:00 in Paris; Jest runs in UTC)
      expect(sent?.text).toContain('November')
      expect(sent?.text).toMatch(/\b10:00\b/)
      expect(sent?.text).toContain('GMT+1')
      expect(sent?.text).toContain('https://meet.twake.test/abc-defg-hij')
      expect(sent?.text).toContain('https://twake.test/calendar/events/uid-1')
      expect(analytics.events).toContainEqual(closedWith('created'))
    })

    // D769 (updates D672): the room shows the meeting as a card, the same
    // text as before kept for every other client
    it('tells the room of the meeting itself, beside the same text', async () => {
      const { repository, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })

      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      const told = (await repository.fetchRoomMessages(ROOM)).at(-1)
      expect(told?.text).toBe(repository.sentMessages[0]?.text)
      expect(told?.text).toContain('Sprint review')
      expect(told?.text).toContain('https://meet.twake.test/abc-defg-hij')
      // Its attendees by their Matrix id (meeting card v2), never an address
      const { attendees: _addresses, ...event } = MEETING
      expect(told?.calendarEvent).toEqual({
        ...event,
        attendees: [
          { userId: null, name: 'Me' },
          { userId: BOB, name: 'Bob' }
        ]
      })
    })

    it('tells the room once, and opens no tab', async () => {
      const tabs = stubTabs()
      const { repository, analytics, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })
      await isClosed()
      await settle()

      expect(repository.sentMessages).toHaveLength(1)
      expect(tabs.opened()).toEqual([])
      expect(closings(analytics)).toEqual(['created'])
    })

    it('gives the hours in the zone of the sender, named, when Calendar gives none', async () => {
      const { repository, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create({ ...MEETING, timeZone: '' })
      })

      // The zone of the browser of the sender: UTC in Jest (jest.config.js)
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      expect(repository.sentMessages[0]?.text).toMatch(/\b9:00\b/)
      expect(repository.sentMessages[0]?.text).toMatch(/\bUTC\b/)
    })

    it('tells the room of a meeting whose title starts with a slash', async () => {
      const { repository, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create({ ...MEETING, title: '/weekly sync' })
      })

      // Never read as a command of a bot, never refused as an unknown one
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      expect(repository.sentMessages[0]).toMatchObject({ command: null })
      expect(repository.sentMessages[0]?.text).toContain('/weekly sync')
    })

    it('says so when the message of the meeting cannot be sent', async () => {
      const { repository, scheduler } = renderPane()
      repository.failSendingWith('request_failed')
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })

      await isClosed()
      expect(await screen.findByTestId('composer-problem')).toBeTruthy()
    })
  })

  /*
   * No address in the message (orchestrator, 2026-11-20, privacy): every
   * member reads the key of the message, so Calendar's attendees go out by
   * their Matrix id, found in the address book of ToM that « Schedule a
   * meeting » already reads, and their name; one the book does not know
   * goes out with a name alone, one with neither still counts.
   */
  describe('the people the room is told the meeting invites', () => {
    /** The meeting the room was told of, once sent. */
    const told = async (
      repository: InMemoryChatRepository
    ): Promise<unknown> => {
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      return (await repository.fetchRoomMessages(ROOM)).at(-1)?.calendarEvent
    }

    /** An address, written anywhere: a text with something before its @. */
    const ADDRESS = /[^"@\s]+@[^"@\s]+/

    it('names a person of the address book by any of their addresses, whatever its case', async () => {
      const { repository, directory, scheduler } = renderPane()
      jest.spyOn(directory, 'fetchAddressBook').mockResolvedValue([
        { ...bob, emails: ['bob.martin@twake.test', 'bob@twake.test'] },
        {
          ...bob,
          userId: '@carol:twake.test',
          displayName: 'Carol',
          emails: ['carol@twake.test']
        }
      ])
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create({
          ...MEETING,
          attendees: [
            { email: 'Bob@Twake.test', name: 'Bob' },
            { email: 'carol@twake.test', name: null }
          ]
        })
      })

      expect(await told(repository)).toHaveProperty('attendees', [
        { userId: BOB, name: 'Bob' },
        { userId: '@carol:twake.test', name: null }
      ])
    })

    it('names one the address book does not know by their name alone, and keeps one with neither', async () => {
      const { repository, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create({
          ...MEETING,
          attendees: [
            { email: 'dan@elsewhere.test', name: 'Dan' },
            { email: 'eve@elsewhere.test', name: null }
          ]
        })
      })

      const meeting = await told(repository)
      expect(meeting).toHaveProperty('attendees', [
        { userId: null, name: 'Dan' },
        { userId: null, name: null }
      ])
      expect(JSON.stringify(meeting)).not.toMatch(ADDRESS)
    })

    // Calendar may give the address as the name of one without a name
    it('never sends an address given as a name', async () => {
      const { repository, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create({
          ...MEETING,
          attendees: [
            { email: 'bob@twake.test', name: 'bob@twake.test' },
            { email: 'dan@elsewhere.test', name: 'dan@elsewhere.test' }
          ]
        })
      })

      const meeting = await told(repository)
      expect(meeting).toHaveProperty('attendees', [
        { userId: BOB, name: null },
        { userId: null, name: null }
      ])
      expect(JSON.stringify(meeting)).not.toMatch(ADDRESS)
    })

    it('tells the room all the same when the address book cannot be read, nobody named by an id', async () => {
      const { repository, directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })

      const meeting = await told(repository)
      expect(meeting).toHaveProperty('attendees', [
        { userId: null, name: 'Me' },
        { userId: null, name: 'Bob' }
      ])
      expect(JSON.stringify(meeting)).not.toMatch(ADDRESS)
    })

    it('tells the room all the same without ToM, nobody named by an id', async () => {
      const { repository, scheduler } = renderPane({ hasNoDirectory: true })
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.create(MEETING)
      })

      expect(await told(repository)).toHaveProperty('attendees', [
        { userId: null, name: 'Me' },
        { userId: null, name: 'Bob' }
      ])
    })
  })

  describe('when the form is closed in Calendar without saving', () => {
    it('closes the dialog, nothing sent, no tab', async () => {
      const tabs = stubTabs()
      const { repository, analytics, scheduler } = renderPane()
      await openMeetingForm(scheduler)
      await fromCalendar(() => {
        scheduler.ready()
      })

      await fromCalendar(() => {
        scheduler.cancel()
      })

      await isClosed()
      await settle()
      expect(repository.sentMessages).toEqual([])
      expect(tabs.opened()).toEqual([])
      expect(analytics.events).toContainEqual(closedWith('cancelled'))
    })
  })

  // Calendar failed (session ended, intent refused, not served) or did not
  // show its form in 30 s: its page for a new event, in a tab
  describe('when Calendar cannot show its form in Chat', () => {
    it('closes the dialog and opens the form of Calendar in a tab, the other people invited', async () => {
      const tabs = stubTabs()
      const { repository, analytics, scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.fail('session ended')
      })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(repository.sentMessages).toEqual([])
      expect(analytics.events).toContainEqual(closedWith('unavailable'))
    })

    it('opens the form in a tab when Calendar gives up after showing it', async () => {
      const tabs = stubTabs()
      const { scheduler } = renderPane()
      await openMeetingForm(scheduler)
      await fromCalendar(() => {
        scheduler.ready()
        scheduler.hideCross()
      })

      await fromCalendar(() => {
        scheduler.fail('session ended')
      })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
    })

    it('gives a link to the form when the browser refuses the tab', async () => {
      stubTabs(true)
      const { scheduler } = renderPane()
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.fail()
      })

      await isClosed()
      // A tab opened without a click of the user is blocked: one click away
      await waitFor(() => {
        expect(linkTo(TAB)).toBe(true)
      })
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy()
    })

    // Twake-mui's Snackbar hides itself after 2 s: the link would go before
    // it is read. It goes through the toast host (D636): it stays until closed.
    it('keeps the link to the form past the 2 s of a default toast', async () => {
      stubTabs(true)
      const { scheduler } = renderPane()
      await openMeetingForm(scheduler)
      await fromCalendar(() => {
        scheduler.fail()
      })
      await waitFor(() => {
        expect(linkTo(TAB)).toBe(true)
      })

      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 2400))
      })

      expect(linkTo(TAB)).toBe(true)
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy()
    })

    it('lets the user close the notice of the refused tab', async () => {
      stubTabs(true)
      const { scheduler } = renderPane()
      await openMeetingForm(scheduler)
      await fromCalendar(() => {
        scheduler.fail()
      })
      await screen.findByText(UNAVAILABLE)

      fireEvent.click(screen.getByRole('button', { name: 'Close' }))

      await waitFor(() => {
        expect(screen.queryByText(UNAVAILABLE)).toBeNull()
      })
    })

    it('opens an empty form in the tab when nobody could be read', async () => {
      const tabs = stubTabs()
      const { scheduler } = renderPane({
        fetchMembers: () => Promise.reject(new Error('down'))
      })
      await openMeetingForm(scheduler)

      await fromCalendar(() => {
        scheduler.fail()
      })

      await waitFor(() => {
        expect(tabs.opened()).toEqual([`${CALENDAR}/newEvent`])
      })
    })
  })

  describe('closed by the user before Calendar answered', () => {
    it('opens no tab and tracks nothing more when Calendar fails afterwards', async () => {
      const tabs = stubTabs()
      const { analytics, scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await isClosed()
      await fromCalendar(() => {
        scheduler.fail()
      })
      await settle()

      expect(tabs.opened()).toEqual([])
      expect(linkTo(TAB)).toBe(false)
      expect(closings(analytics)).toEqual(['cancelled'])
    })

    it('sends nothing when Calendar answers afterwards', async () => {
      const { repository, analytics, scheduler } = renderPane()
      const { dialog } = await openMeetingForm(scheduler)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await isClosed()
      await fromCalendar(() => {
        scheduler.create(MEETING)
      })
      await settle()

      expect(repository.sentMessages).toEqual([])
      expect(closings(analytics)).toEqual(['cancelled'])
    })

    it('never asks Calendar for the form when closed while the members are read', async () => {
      let answer: (members: readonly RoomMemberDetail[]) => void = () =>
        undefined
      const { scheduler } = renderPane({
        fetchMembers: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })
      await chooseScheduleMeeting()
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await isClosed()
      act(() => {
        answer([member(ME), member(BOB)])
      })
      await settle()

      expect(scheduler.scheduled).toEqual([])
    })
  })

  // Review of #1050 (2026-11-07)
  describe('opened again in the same session', () => {
    it('reads the address book once, not at every opening', async () => {
      const { directory, scheduler } = renderPane()
      const reads = jest.spyOn(directory, 'fetchAddressBook')

      const first = await openMeetingForm(scheduler)
      fireEvent.click(
        within(first.dialog).getByRole('button', { name: 'Close' })
      )
      await isClosed()
      const second = await openMeetingForm(scheduler)

      // The address book of the app, read once and kept: never per opening
      expect(second.attendees).toEqual(['bob@twake.test'])
      expect(reads).toHaveBeenCalledTimes(1)
    })
  })

  // ToM down at the opening (Clément, 2026-11-08): the form all the same,
  // nobody added, a toast that says so, and nothing kept of the failure
  describe('when the address book cannot be read', () => {
    const ATTENDEES_UNAVAILABLE = 'Attendees could not be added'

    it('opens the form all the same, with no attendee', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      const { attendees } = await openMeetingForm(scheduler)

      expect(attendees).toEqual([])
    })

    it('says in a toast that the attendees could not be added', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      await openMeetingForm(scheduler)

      expect((await screen.findByRole('alert')).textContent).toContain(
        ATTENDEES_UNAVAILABLE
      )
    })

    it('says it in a toast, never inside the dialog over the form', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      const { dialog } = await openMeetingForm(scheduler)

      await screen.findByRole('alert')
      expect(within(dialog).queryByText(ATTENDEES_UNAVAILABLE)).toBeNull()
    })

    it('keeps the toast past the 2 s of a default toast', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      await openMeetingForm(scheduler)
      await screen.findByRole('alert')
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 2400))
      })

      expect(screen.getByRole('alert').textContent).toContain(
        ATTENDEES_UNAVAILABLE
      )
    })

    it('closes the toast by its close button, the form still open', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      await openMeetingForm(scheduler)
      const toast = await screen.findByRole('alert')
      fireEvent.click(within(toast).getByRole('button', { name: 'Close' }))

      await waitFor(() => {
        expect(screen.queryByRole('alert')).toBeNull()
      })
      const dialog = screen.getByRole('dialog', { name: SCHEDULE })
      expect(dialog.contains(scheduler.scheduled[0]?.container ?? null)).toBe(
        true
      )
      expect(scheduler.stopCount).toBe(0)
    })

    it('reads the address book again at the next opening, the attendees back', async () => {
      const { directory, scheduler } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))

      const first = await openMeetingForm(scheduler)
      expect(first.attendees).toEqual([])
      fireEvent.click(
        within(first.dialog).getByRole('button', { name: 'Close' })
      )
      await isClosed()
      const second = await openMeetingForm(scheduler)

      // ToM is back: Bob is an attendee again, nothing of the outage kept
      expect(second.attendees).toEqual(['bob@twake.test'])
    })
  })

  // No ToM, or people without an address: nothing went wrong, no toast
  // (Clément, 2026-11-08: « pas de mail, tant pis »)
  describe('when there is nothing to tell', () => {
    it('shows no toast without ToM, the form opened with no attendee', async () => {
      const { scheduler } = renderPane({ hasNoDirectory: true })

      const { attendees } = await openMeetingForm(scheduler)

      expect(attendees).toEqual([])
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    // The toast is of an address book that cannot be read, not of the members
    it('shows no toast when the members cannot be read, the book read', async () => {
      const { scheduler } = renderPane({
        fetchMembers: () => Promise.reject(new Error('down'))
      })

      const { attendees } = await openMeetingForm(scheduler)

      expect(attendees).toEqual([])
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('shows no toast when a member has no address, left out silently', async () => {
      const { scheduler } = renderPane()

      const { attendees } = await openMeetingForm(scheduler)

      // The stranger has no address in the book: only Bob is invited
      expect(attendees).toEqual(['bob@twake.test'])
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('the opening, tracked', () => {
    it('says the form was opened from the keyboard', async () => {
      const { analytics, scheduler } = renderPane()
      await openAttachMenu()
      await screen.findByTestId('composer-meeting')
      const search = screen.getByRole('combobox', { name: 'Type to search' })

      fireEvent.change(search, { target: { value: 'event' } })
      fireEvent.keyDown(search, { key: 'Enter' })

      await screen.findByRole('dialog', { name: SCHEDULE })
      await waitFor(() => {
        expect(scheduler.scheduled).toHaveLength(1)
      })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'meeting_form_opened',
          input: 'keyboard'
        })
      )
    })

    it('says the form was opened, then cancelled, when cancelled while the members are read', async () => {
      const { analytics } = renderPane({
        // Never answers: the user gives up first
        fetchMembers: () => new Promise(() => undefined)
      })
      await chooseScheduleMeeting()
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

      await isClosed()
      expect(formEvents(analytics)).toEqual([
        'meeting_form_opened',
        'meeting_form_closed'
      ])
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'meeting_form_opened',
          input: 'pointer'
        })
      )
    })
  })
})
