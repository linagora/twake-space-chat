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
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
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
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    directory: new InMemoryDirectory({ contacts: [bob] }),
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
  return { repository, analytics }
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
  fireEvent.click(await screen.findByRole('menuitem', { name: SCHEDULE }))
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

const closedWith = (outcome: string): unknown =>
  expect.objectContaining({ name: 'meeting_form_closed', outcome })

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
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'meeting_form_opened',
          attendeeCount: 1,
          missingCount: 1,
          input: 'pointer'
        })
      )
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
      // In the language of the user, at the hour of their zone (UTC in Jest)
      expect(sent?.text).toContain('November')
      expect(sent?.text).toMatch(/\b9:00/)
      expect(sent?.text).toContain('https://meet.twake.test/abc-defg-hij')
      expect(sent?.text).toContain('https://twake.test/calendar/event/uid-1')
      expect(analytics.events).toContainEqual(closedWith('created'))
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
})
