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
import { type ReactElement } from 'react'

import {
  Dialog,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider,
  overlayThemeOptions,
  type SpaceOverlay
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME, withThemeOptions } from '@/app/theme'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

/*
 * « Schedule a meeting » in the « + » of the composer (Clément, 2026-11-07):
 * the form of Twake Calendar framed in a dialog of Chat, the other members
 * invited, and the room told of the meeting once created. The messages are
 * those of the contract agreed with Calendar (`twake-calendar:*`).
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
// A path: the origin Chat talks to is not the address of the form
const CALENDAR = 'https://twake.test/calendar'
const CALENDAR_ORIGIN = 'https://twake.test'
const FORM = `${CALENDAR}/embed/newEvent?attendee=bob%40twake.test`
const TAB = `${CALENDAR}/newEvent?attendee=bob%40twake.test`

const SCHEDULE = 'Schedule a meeting'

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
  isCreator: false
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

const MEETING = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/event/uid-1'
}

interface Seed {
  /** The Calendar of the deployment; null: none. */
  calendarUrl?: string | null
  /** Inside Twake Space: its dialogs go to the overlay (D111). */
  overlay?: SpaceOverlay
  /** The members are read by this; default: the room as it is. */
  fetchMembers?: () => Promise<readonly RoomMemberDetail[]>
  /** The homeserver has no ToM: no address book at all. */
  hasNoDirectory?: boolean
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  directory: InMemoryDirectory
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
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    ...(seed.hasNoDirectory ? {} : { directory }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const calendarUrl =
    seed.calendarUrl === undefined ? CALENDAR : seed.calendarUrl
  render(
    inTheme(
      seed.overlay ?? null,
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
          <ChatPane
            roomId={ROOM}
            isInfoOpen={false}
            onToggleInfo={() => undefined}
            onSearch={() => undefined}
            onOpenThread={() => undefined}
            onOpenProfile={() => undefined}
            mentionInsertion={null}
            focusEventId={null}
            isListFolded={false}
            onToggleList={() => undefined}
            isEmbedded={seed.overlay !== undefined}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    )
  )
  return { repository, analytics, directory }
}

/** In English, in the theme of the app; inside Twake Space, as main.tsx builds it. */
function inTheme(overlay: SpaceOverlay | null, ui: ReactElement): ReactElement {
  return (
    <TwakeMuiThemeProvider
      themeOptions={
        overlay
          ? withThemeOptions(ACCESSIBLE_THEME, overlayThemeOptions(overlay))
          : ACCESSIBLE_THEME
      }
    >
      <SpaceOverlayProvider overlay={overlay}>
        <I18nProvider lang="en">{ui}</I18nProvider>
      </SpaceOverlayProvider>
    </TwakeMuiThemeProvider>
  )
}

/** The overlay Twake Space frames over its page, connected. */
function makeOverlay(): { overlay: SpaceOverlay; body: HTMLElement } {
  const body = document.createElement('div')
  body.dataset.overlay = ''
  document.body.append(body)
  return {
    body,
    overlay: {
      getStatus: () => 'connected',
      getBody: () => body,
      subscribe: () => () => undefined
    }
  }
}

/** The tabs the page opens: where each one went. */
function stubTabs(isRefused = false): { opened: () => string[] } {
  const tabs: { location: { href: string } }[] = []
  const open = jest.spyOn(window, 'open').mockImplementation(() => {
    if (isRefused) return null
    const location = { href: '' }
    const tab = Object.create(window) as Window
    Object.defineProperties(tab, {
      opener: { value: window, writable: true },
      location: { value: location }
    })
    tabs.push({ location })
    return tab
  })
  return {
    // Opened at its address, or blank and then sent there
    opened: () => [
      ...open.mock.calls.flatMap(([url]) =>
        url === undefined || String(url) === '' ? [] : [String(url)]
      ),
      ...tabs.flatMap(tab => (tab.location.href ? [tab.location.href] : []))
    ]
  }
}

const meetingItem = (): HTMLElement | null =>
  screen.queryByRole('menuitem', { name: SCHEDULE })

/** The « + » of the composer, open. */
async function openAttachMenu(): Promise<void> {
  fireEvent.click(await screen.findByTestId('composer-attach'))
}

/** « Schedule a meeting », chosen: the dialog and the frame of Calendar. */
async function openMeetingForm(): Promise<{
  dialog: HTMLElement
  frame: HTMLIFrameElement
}> {
  await openAttachMenu()
  // A click of a pointer (detail 1): one with detail 0 comes from the keyboard
  fireEvent.click(await screen.findByRole('menuitem', { name: SCHEDULE }), {
    detail: 1
  })
  const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
  const frame = await waitFor(() => {
    const found = dialog.querySelector('iframe')
    if (!found) throw new Error('No frame yet')
    return found
  })
  return { dialog, frame }
}

/** The window of the frame, where Chat greets Calendar. */
function windowOf(frame: HTMLIFrameElement): Window {
  const target = frame.contentWindow
  if (!target) throw new Error('A frame out of the page')
  return target
}

/** A message posted to Chat, by the frame of Calendar unless said otherwise. */
function post(
  frame: HTMLIFrameElement,
  data: unknown,
  from: { origin?: string; source?: Window | null } = {}
): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: from.origin ?? CALENDAR_ORIGIN,
        source: from.source === undefined ? frame.contentWindow : from.source
      })
    )
  })
}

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

/** Lets a second message, if any, reach the room before counting. */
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
    document.querySelectorAll('[data-overlay]').forEach(node => {
      node.remove()
    })
  })

  describe('the « + » of the composer', () => {
    it('offers to schedule a meeting with Twake Calendar', async () => {
      renderPane()

      await openAttachMenu()

      expect(
        await screen.findByRole('menuitem', { name: SCHEDULE })
      ).toBeTruthy()
    })

    it('offers nothing without Twake Calendar', async () => {
      renderPane({ calendarUrl: null })

      await openAttachMenu()

      expect(meetingItem()).toBeNull()
    })
  })

  describe('the dialog', () => {
    it('frames the form of Calendar with the other people of the room invited', async () => {
      const { analytics } = renderPane()

      const { frame } = await openMeetingForm()

      // Bob by his address; the stranger has none, the bot is nobody to invite
      expect(frame.getAttribute('src')).toBe(FORM)
      // A frame has a name for a screen reader (axe: frame-title)
      expect(frame.getAttribute('title')).toBeTruthy()
      // Tracked at the click, before the members are read: no counts there
      // (coordinator, 2026-11-07), they go on `meeting_form_closed`
      expect(analytics.events).toContainEqual({
        name: 'meeting_form_opened',
        input: 'pointer'
      })
    })

    it('shows it is loading while the members are read', async () => {
      let answer: (members: readonly RoomMemberDetail[]) => void = () =>
        undefined
      renderPane({
        fetchMembers: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })

      await openAttachMenu()
      fireEvent.click(await screen.findByRole('menuitem', { name: SCHEDULE }))
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })

      // The members of the room before the form, never an empty one first
      await waitFor(() => {
        within(dialog).getByRole('progressbar')
      })
      expect(dialog.querySelector('iframe')).toBeNull()
      act(() => {
        answer([member(ME), member(BOB)])
      })
      await waitFor(() => {
        expect(dialog.querySelector('iframe')?.getAttribute('src')).toBe(FORM)
      })
    })

    it('ignores a message of Calendar while the members are still read', async () => {
      let answer: (members: readonly RoomMemberDetail[]) => void = () =>
        undefined
      const { repository } = renderPane({
        fetchMembers: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })
      await openAttachMenu()
      fireEvent.click(await screen.findByRole('menuitem', { name: SCHEDULE }))
      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
      await waitFor(() => {
        within(dialog).getByRole('progressbar')
      })

      // No frame yet: nothing can come from it, whatever its origin says
      for (const source of [null, window]) {
        act(() => {
          window.dispatchEvent(
            new MessageEvent('message', {
              data: { type: 'twake-calendar:event-created', event: MEETING },
              origin: CALENDAR_ORIGIN,
              source
            })
          )
        })
      }

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(repository.sentMessages).toEqual([])
      act(() => {
        answer([member(ME), member(BOB)])
      })
      await waitFor(() => {
        expect(dialog.querySelector('iframe')?.getAttribute('src')).toBe(FORM)
      })
    })

    it('frames an empty form when the members cannot be read', async () => {
      renderPane({ fetchMembers: () => Promise.reject(new Error('down')) })

      const { frame } = await openMeetingForm()

      expect(frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
    })

    // Mutator on #1050 (2026-11-07): who the form invited, when nobody could be read
    it.each([
      ['the members', 'members'],
      ['the address book', 'book']
    ] as const)(
      'frames an empty form when %s cannot be read, and says it invited nobody',
      async (_case, failing) => {
        const { analytics, directory } = renderPane(
          failing === 'members'
            ? { fetchMembers: () => Promise.reject(new Error('down')) }
            : {}
        )
        if (failing === 'book') {
          jest
            .spyOn(directory, 'fetchAddressBook')
            .mockRejectedValue(new Error('down'))
        }

        const { dialog, frame } = await openMeetingForm()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

        expect(frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
        await isClosed()
        expect(analytics.events).toContainEqual({
          name: 'meeting_form_closed',
          outcome: 'cancelled',
          attendeeCount: 0,
          missingCount: 0
        })
      }
    )

    it('stays in the page of Chat inside Twake Space, never on its overlay', async () => {
      const { overlay, body } = makeOverlay()
      renderPane({ overlay })

      const { dialog } = await openMeetingForm()

      // Calendar greets only its window.parent: the window of Chat
      expect(body.contains(dialog)).toBe(false)
      expect(document.body.contains(dialog)).toBe(true)
    })

    it('(the harness) sends any other dialog to the overlay of Twake Space', async () => {
      const { overlay, body } = makeOverlay()

      render(
        inTheme(
          overlay,
          <Dialog open>
            <p>Another dialog</p>
          </Dialog>
        )
      )

      expect(body.contains(await screen.findByText('Another dialog'))).toBe(
        true
      )
    })

    it('closes by its close button, nothing sent', async () => {
      const { repository, analytics } = renderPane()
      const { dialog } = await openMeetingForm()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

      await isClosed()
      expect(repository.sentMessages).toEqual([])
      expect(analytics.events).toContainEqual(closedWith('cancelled'))
    })

    it('closes with Escape, nothing sent', async () => {
      const { repository } = renderPane()
      const { dialog } = await openMeetingForm()

      fireEvent.keyDown(dialog, { key: 'Escape' })

      await isClosed()
      expect(repository.sentMessages).toEqual([])
    })
  })

  describe('talking with Calendar', () => {
    it('greets the frame, at its origin only, once it is loaded', async () => {
      renderPane()
      const { frame } = await openMeetingForm()
      const toFrame = jest.spyOn(windowOf(frame), 'postMessage')

      fireEvent.load(frame)

      expect(toFrame).toHaveBeenCalledWith(
        { type: 'twake-calendar:hello' },
        CALENDAR_ORIGIN
      )
    })

    it('greets the frame again when Calendar says it is ready', async () => {
      renderPane()
      const { frame } = await openMeetingForm()
      const toFrame = jest.spyOn(windowOf(frame), 'postMessage')

      post(frame, { type: 'twake-calendar:ready' })

      expect(toFrame).toHaveBeenCalledWith(
        { type: 'twake-calendar:hello' },
        CALENDAR_ORIGIN
      )
    })

    it('closes the dialog and tells the room of the meeting created', async () => {
      const { repository, analytics } = renderPane()
      const { frame } = await openMeetingForm()

      post(frame, { type: 'twake-calendar:event-created', event: MEETING })

      await isClosed()
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      const [sent] = repository.sentMessages
      // A plain message of the room, its text made in calendarEmbed.spec.ts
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
      expect(sent?.text).toContain('https://twake.test/calendar/event/uid-1')
      expect(analytics.events).toContainEqual(closedWith('created'))
    })

    it('gives the hours in the zone of the sender, named, when Calendar gives none', async () => {
      const { repository } = renderPane()
      const { frame } = await openMeetingForm()

      post(frame, {
        type: 'twake-calendar:event-created',
        event: { ...MEETING, timeZone: '' }
      })

      // The zone of the browser of the sender: UTC in Jest (jest.config.js)
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      expect(repository.sentMessages[0]?.text).toMatch(/\b9:00\b/)
      expect(repository.sentMessages[0]?.text).toMatch(/\bUTC\b/)
    })

    it('tells the room of a meeting whose title starts with a slash', async () => {
      const { repository } = renderPane()
      const { frame } = await openMeetingForm()

      post(frame, {
        type: 'twake-calendar:event-created',
        event: { ...MEETING, title: '/weekly sync' }
      })

      // Never read as a command of a bot, never refused as an unknown one
      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      expect(repository.sentMessages[0]).toMatchObject({ command: null })
      expect(repository.sentMessages[0]?.text).toContain('/weekly sync')
    })

    it('says so when the message of the meeting cannot be sent', async () => {
      const { repository } = renderPane()
      repository.failSendingWith('request_failed')
      const { frame } = await openMeetingForm()

      post(frame, { type: 'twake-calendar:event-created', event: MEETING })

      await isClosed()
      expect(await screen.findByTestId('composer-problem')).toBeTruthy()
    })

    it('closes the dialog when the user closes the form of Calendar', async () => {
      const { repository, analytics } = renderPane()
      const { frame } = await openMeetingForm()

      post(frame, { type: 'twake-calendar:closed' })

      await isClosed()
      expect(repository.sentMessages).toEqual([])
      expect(analytics.events).toContainEqual(closedWith('cancelled'))
    })

    it('ignores a message of another origin, even from its frame', async () => {
      const { repository } = renderPane()
      const { frame } = await openMeetingForm()

      post(
        frame,
        { type: 'twake-calendar:event-created', event: MEETING },
        { origin: 'https://evil.test' }
      )
      post(
        frame,
        { type: 'twake-calendar:closed' },
        { origin: 'https://evil.test' }
      )

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(repository.sentMessages).toEqual([])
    })

    it('ignores a message of the origin of Calendar that its frame did not send', async () => {
      const { repository } = renderPane()
      const { frame } = await openMeetingForm()

      post(
        frame,
        { type: 'twake-calendar:event-created', event: MEETING },
        { source: window }
      )
      post(frame, { type: 'twake-calendar:closed' }, { source: null })

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(repository.sentMessages).toEqual([])
    })
  })

  describe('when Calendar cannot show its form in Chat', () => {
    it('opens the form in a tab when Calendar asks the user to sign in', async () => {
      const tabs = stubTabs()
      const { analytics } = renderPane()
      const { frame } = await openMeetingForm()

      post(frame, { type: 'twake-calendar:login-required' })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(analytics.events).toContainEqual(closedWith('login_required'))
    })

    it('opens the form in a tab when Calendar has not answered 10 s after its frame loaded', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      const { analytics } = renderPane()
      const { frame } = await openMeetingForm()

      fireEvent.load(frame)
      act(() => {
        jest.advanceTimersByTime(5_000)
      })
      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(tabs.opened()).toEqual([])
      act(() => {
        jest.advanceTimersByTime(5_100)
      })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(analytics.events).toContainEqual(closedWith('no_answer'))
    })

    it('waits for the frame to load before counting the 10 s', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      renderPane()
      const { frame } = await openMeetingForm()

      // A slow network: the frame takes 20 s to load
      act(() => {
        jest.advanceTimersByTime(20_000)
      })
      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(tabs.opened()).toEqual([])
      fireEvent.load(frame)
      act(() => {
        jest.advanceTimersByTime(5_000)
      })

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(tabs.opened()).toEqual([])
    })

    it('keeps the form once Calendar said it is ready, however long it takes', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      renderPane()
      const { frame } = await openMeetingForm()

      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })
      act(() => {
        jest.advanceTimersByTime(60_000)
      })

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(tabs.opened()).toEqual([])
    })

    it('gives a link to the form when the browser refuses the tab', async () => {
      stubTabs(true)
      renderPane()
      const { frame } = await openMeetingForm()

      post(frame, { type: 'twake-calendar:login-required' })

      await isClosed()
      // A tab opened without a click of the user is blocked: one click away
      await waitFor(() => {
        expect(
          screen
            .getAllByRole('link')
            .some(link => link.getAttribute('href') === TAB)
        ).toBe(true)
      })
    })
  })

  // Review of #1050 (2026-11-07)
  describe('opened again in the same session', () => {
    it('reads the address book once, not at every opening', async () => {
      const { directory } = renderPane()
      const reads = jest.spyOn(directory, 'fetchAddressBook')

      const first = await openMeetingForm()
      fireEvent.click(
        within(first.dialog).getByRole('button', { name: 'Close' })
      )
      await isClosed()
      const second = await openMeetingForm()

      // The address book of the app, read once and kept: never per opening
      expect(second.frame.getAttribute('src')).toBe(FORM)
      expect(reads).toHaveBeenCalledTimes(1)
    })
  })

  // ToM down at the opening (Clément, 2026-11-08): the form all the same,
  // nobody added, a toast that says so, and nothing kept of the failure
  describe('when the address book cannot be read', () => {
    const ATTENDEES_UNAVAILABLE = 'Attendees could not be added'

    it('frames the form all the same, with no attendee', async () => {
      const { directory } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      const { frame } = await openMeetingForm()

      expect(frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
    })

    it('says in a toast that the attendees could not be added', async () => {
      const { directory } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      await openMeetingForm()

      expect((await screen.findByRole('alert')).textContent).toContain(
        ATTENDEES_UNAVAILABLE
      )
    })

    it('says it in a toast, never inside the dialog over the form', async () => {
      const { directory } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      const { dialog } = await openMeetingForm()

      await screen.findByRole('alert')
      expect(within(dialog).queryByText(ATTENDEES_UNAVAILABLE)).toBeNull()
    })

    it('closes the toast by its close button, the form still open', async () => {
      const { directory } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValue(new Error('ToM answered 500'))

      const { frame } = await openMeetingForm()
      const toast = await screen.findByRole('alert')
      fireEvent.click(within(toast).getByRole('button', { name: 'Close' }))

      await waitFor(() => {
        expect(screen.queryByRole('alert')).toBeNull()
      })
      expect(
        screen.getByRole('dialog', { name: SCHEDULE }).contains(frame)
      ).toBe(true)
    })

    it('reads the address book again at the next opening, the attendees back', async () => {
      const { directory } = renderPane()
      jest
        .spyOn(directory, 'fetchAddressBook')
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))

      const first = await openMeetingForm()
      expect(first.frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
      fireEvent.click(
        within(first.dialog).getByRole('button', { name: 'Close' })
      )
      await isClosed()
      const second = await openMeetingForm()

      // ToM is back: Bob is an attendee again, nothing of the outage kept
      expect(second.frame.getAttribute('src')).toBe(FORM)
    })
  })

  // No ToM, or people without an address: nothing went wrong, no toast
  // (Clément, 2026-11-08: « pas de mail, tant pis »)
  describe('when there is nothing to tell', () => {
    it('shows no toast without ToM, the form framed with no attendee', async () => {
      renderPane({ hasNoDirectory: true })

      const { frame } = await openMeetingForm()

      expect(frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    // The toast is of an address book that cannot be read, not of the members
    it('shows no toast when the members cannot be read, the book read', async () => {
      renderPane({ fetchMembers: () => Promise.reject(new Error('down')) })

      const { frame } = await openMeetingForm()

      expect(frame.getAttribute('src')).toBe(`${CALENDAR}/embed/newEvent`)
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('shows no toast when a member has no address, left out silently', async () => {
      renderPane()

      const { frame } = await openMeetingForm()

      // The stranger has no address in the book: only Bob is invited
      expect(frame.getAttribute('src')).toBe(FORM)
      await settle()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('when the frame of Calendar loads another page once ready', () => {
    it('gives back the close button of Chat', async () => {
      renderPane()
      const { dialog, frame } = await openMeetingForm()
      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })
      expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()

      // Its session ended: the frame went to another page (the SSO, an error)
      fireEvent.load(frame)

      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy()
    })

    it('opens the form in a tab when Calendar does not say ready again in 10 s', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      const { analytics } = renderPane()
      const { frame } = await openMeetingForm()
      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })

      fireEvent.load(frame)
      act(() => {
        jest.advanceTimersByTime(10_100)
      })

      await isClosed()
      await waitFor(() => {
        expect(tabs.opened()).toEqual([TAB])
      })
      expect(closings(analytics)).toEqual(['no_answer'])
    })

    it('keeps the form when Calendar says ready again', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      renderPane()
      const { frame } = await openMeetingForm()
      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })

      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })
      act(() => {
        jest.advanceTimersByTime(60_000)
      })

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(tabs.opened()).toEqual([])
    })
  })

  describe('a click beside the dialog', () => {
    it('closes it while Calendar is not ready', async () => {
      const { analytics } = renderPane()
      const { frame } = await openMeetingForm()
      fireEvent.load(frame)

      clickBeside()

      await isClosed()
      expect(closings(analytics)).toEqual(['cancelled'])
    })

    it('keeps the form of Calendar once ready: only its own close ends it', async () => {
      const { repository, analytics } = renderPane()
      const { frame } = await openMeetingForm()
      fireEvent.load(frame)
      post(frame, { type: 'twake-calendar:ready' })

      // What is being written in the form is never lost by a stray click
      clickBeside()

      expect(screen.getByRole('dialog', { name: SCHEDULE })).toBeTruthy()
      expect(closings(analytics)).toEqual([])
      expect(repository.sentMessages).toEqual([])
    })
  })

  describe('one end of the form only', () => {
    /** Two messages of the frame, before the page draws again. */
    const postTwice = (
      frame: HTMLIFrameElement,
      first: unknown,
      second: unknown
    ): void => {
      act(() => {
        for (const data of [first, second]) {
          window.dispatchEvent(
            new MessageEvent('message', {
              data,
              origin: CALENDAR_ORIGIN,
              source: frame.contentWindow
            })
          )
        }
      })
    }

    it('tells the room once when Calendar says the meeting was created twice', async () => {
      const { repository, analytics } = renderPane()
      const { frame } = await openMeetingForm()
      const created = { type: 'twake-calendar:event-created', event: MEETING }

      postTwice(frame, created, created)

      await isClosed()
      await waitFor(() => {
        expect(repository.sentMessages.length).toBeGreaterThan(0)
      })
      await settle()
      expect(repository.sentMessages).toHaveLength(1)
      expect(closings(analytics)).toEqual(['created'])
    })

    it('ends as created when Calendar closes its form right after', async () => {
      const { repository, analytics } = renderPane()
      const { frame } = await openMeetingForm()

      postTwice(
        frame,
        { type: 'twake-calendar:event-created', event: MEETING },
        { type: 'twake-calendar:closed' }
      )

      await isClosed()
      await waitFor(() => {
        expect(repository.sentMessages.length).toBeGreaterThan(0)
      })
      await settle()
      expect(repository.sentMessages).toHaveLength(1)
      expect(closings(analytics)).toEqual(['created'])
    })
  })

  describe('the opening, tracked', () => {
    it('says the form was opened from the keyboard', async () => {
      const { analytics } = renderPane()
      await openAttachMenu()
      const item = await screen.findByRole('menuitem', { name: SCHEDULE })

      item.focus()
      fireEvent.keyDown(item, { key: 'Enter' })

      const dialog = await screen.findByRole('dialog', { name: SCHEDULE })
      await waitFor(() => {
        expect(dialog.querySelector('iframe')).not.toBeNull()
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
      await openAttachMenu()
      fireEvent.click(await screen.findByRole('menuitem', { name: SCHEDULE }), {
        detail: 1
      })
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

  describe('closed before Calendar answered', () => {
    it('opens no tab and tracks nothing more, 10 s later', async () => {
      jest.useFakeTimers()
      const tabs = stubTabs()
      const { analytics } = renderPane()
      const { dialog, frame } = await openMeetingForm()
      fireEvent.load(frame)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await isClosed()
      act(() => {
        jest.advanceTimersByTime(11_000)
      })

      expect(tabs.opened()).toEqual([])
      expect(closings(analytics)).toEqual(['cancelled'])
    })
  })
})
