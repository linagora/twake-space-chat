/** @jest-environment jsdom */
// Issue #1351 (D762): Escape leaves a thread opened in focus. Expanded into
// the middle column (D406), it gives the column back to the conversation and
// goes back to its window, folded; in its window (D3), it folds. The thread
// is never closed, and Escape keeps its meaning where it already has one.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  type ReactElement,
  type ReactNode
} from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import {
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'

// react-router 8 is ES modules only (it reads import.meta), which Jest cannot
// run as CommonJS. This stands in for it: a path is matched against the
// patterns of the <Route> elements, the paths of RoomsScreen being the ones
// under test.
let mockPath = '/'
let mockSearch = new URLSearchParams()
// What a screen left in its navigation (the caret of D509), and its entry
let mockLocationState: unknown = null
let mockLocationKey = 0
/** `navigate`, as far as the screens use it: an address, with a state. */
function mockNavigate(
  to: string | number | { pathname?: string; search?: string },
  options?: { state?: unknown }
): void {
  if (typeof to === 'number') return
  const [pathname = '', query = ''] =
    typeof to === 'string'
      ? to.split('?')
      : [to.pathname ?? mockPath, (to.search ?? '').replace(/^\?/, '')]
  mockPath = pathname || mockPath
  mockSearch = new URLSearchParams(query)
  mockLocationState = options?.state ?? null
  mockLocationKey += 1
}
function mockSetSearchParams(
  update:
    | URLSearchParams
    | Record<string, string>
    | ((params: URLSearchParams) => URLSearchParams)
): void {
  mockSearch =
    typeof update === 'function'
      ? update(new URLSearchParams(mockSearch))
      : new URLSearchParams(update)
}
function mockMatch(pattern: string): Record<string, string> | null {
  const names: string[] = []
  const source = pattern
    .replace(/\/\*$/, '(?:/(.*))?')
    .replace(/:(\w+)/g, (_, name: string) => {
      names.push(name)
      return '([^/]+)'
    })
  if (pattern.endsWith('/*')) names.push('*')
  const found = new RegExp(`^${source}$`).exec(mockPath)
  if (!found) return null
  return Object.fromEntries(names.map((name, i) => [name, found[i + 1] ?? '']))
}
jest.mock('react-router', () => {
  const Params = createContext<Record<string, string>>({})
  return {
    Route: () => null,
    Routes: ({ children }: { children: ReactElement[] }) => {
      for (const route of Children.toArray(children) as ReactElement<{
        path: string
        element: ReactNode
      }>[]) {
        const { path } = route.props
        const params = path === '*' ? {} : mockMatch(path)
        if (params) {
          return createElement(
            Params.Provider,
            { value: params },
            route.props.element
          )
        }
      }
      return null
    },
    useParams: () => useContext(Params),
    useLocation: () => ({
      pathname: mockPath,
      search: mockSearch.toString(),
      state: mockLocationState,
      key: String(mockLocationKey)
    }),
    useSearchParams: () => [mockSearch, mockSetSearchParams],
    useMatch: (pattern: string) => {
      const params = mockMatch(pattern)
      return params ? { params } : null
    },
    useNavigate: () => mockNavigate,
    useNavigationType: () => 'POP',
    NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
  }
})
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

// The frame around the room and its threads is not what is tested: the
// conversation, the thread, their composers and their menus are the real ones
jest.mock('@linagora/twake-react-new-version', () => ({
  NewVersionDialog: () => null
}))
jest.mock('@/app/errorReporting', () => ({
  getFeedbackService: () => undefined
}))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: () => ({}),
  FeedbackBarButton: () => null
}))
jest.mock('@linagora/twake-bar', () => ({
  SdkProvider: ({ children }: { children: unknown }) => children,
  TwakeBar: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => undefined,
    state: { status: 'loading' }
  })
}))
jest.mock('@/ds/AppBar/AppBar', () => ({ AppBar: () => null }))
jest.mock('@/ds/BottomNav/BottomNav', () => ({ BottomNav: () => null }))
jest.mock('./QuickSwitcher', () => ({ QuickSwitcher: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('./SettingsScreen', () => ({ SettingsScreen: () => null }))
jest.mock('./PersonalizeDialog', () => ({ PersonalizeDialog: () => null }))
jest.mock('./StatusDialog', () => ({ StatusDialog: () => null }))
jest.mock('./ActivityScreen', () => ({ ActivityScreen: () => null }))
jest.mock('./AnalyticsConsentBar', () => ({
  AnalyticsConsentBar: () => null,
  PageViews: () => null
}))
jest.mock('./calls/EmbedCall', () => ({ EmbedCall: () => null }))
jest.mock('./calls/FloatingCall', () => ({ FloatingCall: () => null }))
jest.mock('./calls/IncomingCallBanner', () => ({
  IncomingCallBanner: () => null
}))
jest.mock('./calls/CallFailedNotice', () => ({ CallFailedNotice: () => null }))
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
}))
jest.mock('./calls/PipCall', () => ({ PipCall: () => null }))
jest.mock('./AssistantQuestionHost', () => ({
  AssistantQuestionHost: () => null
}))
jest.mock('./ContactsScreen', () => ({
  ContactsScreen: () => null,
  ContactsList: () => null
}))
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  prefetchPanels: () => () => undefined,
  CreatePage: () => null,
  CreateRoomView: () => null,
  CreateRoomScreen: () => null,
  // The popover around the picker is the composer's; its grid is not tested
  EmojiPickerPanel: ({ label }: { label: string }) => (
    <div role="group" aria-label={label} />
  )
}))
jest.mock('./DeviceVerificationDialog', () => ({
  DeviceVerificationDialog: () => null
}))
jest.mock('./EmbedHistory', () => ({ EmbedHistory: () => null }))
jest.mock('./EmbedBadges', () => ({ EmbedBadges: () => null }))
jest.mock('./EmbedNotifications', () => ({ EmbedNotifications: () => null }))
jest.mock('./InfoPanel', () => ({ InfoPanel: () => null }))
jest.mock('./NotificationsWatcher', () => ({
  NotificationsWatcher: () => null
}))
jest.mock('./ProfilePanel', () => ({ ProfilePanel: () => null }))
// jsdom has no User Timing: the time a room takes to open
jest.mock('./roomOpenTiming', () => ({
  markRoomOpenStart: () => undefined,
  markRoomOpenShown: () => undefined
}))
// The room list: one row, where the keyboard can be outside any thread
jest.mock('./RoomList', () => ({
  RoomList: () => (
    <nav aria-label="Rooms">
      <button type="button">A room of the list</button>
    </nav>
  )
}))

// Whole screens on real use cases: the first test also pays for the modules,
// and a timeout there would leave its screen to the tests after it
jest.setTimeout(120_000)

const ME = '@me:test'
const CREATOR = '@creator:test'
const ROOM = '!room:test'
const ROOT = '$root'
const OTHER_ROOT = '$other'

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

const root = (id: string, text: string): Message =>
  aMessage({ id, text, senderId: '@bob:test', senderName: 'Bob' })

interface Screen {
  analytics: InMemoryAnalytics
}

/** The room on screen at `address`, with two threads to open. */
async function renderAt(address: string): Promise<Screen> {
  const [pathname = '', query = ''] = address.split('?')
  mockPath = pathname
  mockSearch = new URLSearchParams(query)
  mockLocationState = null
  const lunch = root(ROOT, 'Lunch on Friday?')
  const budget = root(OTHER_ROOT, 'Budget')
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, hasName: true })],
    infos: [
      {
        roomId: ROOM,
        name: 'General',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [lunch, budget] }
  })
  repository.syncState = 'ready'
  repository.seedThread(ROOT, [
    lunch,
    aMessage({ id: '$reply', text: 'Why not', senderName: 'Bob' }),
    aMessage({
      id: '$mine',
      text: 'I am in',
      senderId: ME,
      senderName: 'Me',
      isOwn: true
    })
  ])
  repository.seedThread(OTHER_ROOT, [budget])
  // A command anyone may ask: the one of the creator of the platform (D151)
  repository.botCommands.set(ROOM, [
    {
      botUserId: CREATOR,
      name: 'gif',
      syntax: 'gif',
      description: 'A GIF',
      argumentNames: [],
      isLastArgumentVariadic: false
    }
  ])
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, NO_PERMISSIONS)
  roomManagement.members.set(ROOM, [
    member(ME, 'Me'),
    member('@bob:test', 'Bob')
  ])
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (): ReactElement => (
    <QueryClientProvider client={client}>
      <ChatAppProvider
        value={{
          app,
          accountKey: ME,
          userId: ME,
          assistantCreatorId: CREATOR
        }}
      >
        {withToasts(<RoomsScreen />)}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  // The address the screens wrote is read again, as the router does
  mockRerender = () => {
    rerender(themed(tree()))
  }
  await settle()
  return { analytics }
}
let mockRerender = (): void => undefined

/** Every read of the screen answered. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
    mockRerender()
    await new Promise(resolve => setTimeout(resolve, 0))
  })

beforeAll(() => {
  // jsdom lays nothing out: every element counts as shown
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
  class NoObserver {
    observe(): void {
      // jsdom lays nothing out
    }
    unobserve(): void {
      // nothing observed
    }
    disconnect(): void {
      // nothing observed
    }
    takeRecords(): [] {
      return []
    }
  }
  globalThis.ResizeObserver = NoObserver
  globalThis.IntersectionObserver = NoObserver as never
  Element.prototype.scrollIntoView = () => undefined
  Element.prototype.scrollTo = () => undefined
  // jsdom has no pointer events: a mouse event stands in
  globalThis.PointerEvent = MouseEvent as never
})
beforeEach(() => {
  // A desktop: the list, the conversation and the windows side by side
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches:
        (!min || Number(min[1]) <= 1280) && (!max || Number(max[1]) >= 1280),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }
  }) as never
  localStorage.clear()
  sessionStorage.clear()
})

// What the user sees of the thread and of its room
const threadWindows = (): HTMLElement[] =>
  screen.queryAllByRole('dialog', { name: 'chat.thread' })
const threadWindow = (): HTMLElement => {
  const [only, ...others] = threadWindows()
  if (!only) throw new Error('the thread has no window on screen')
  if (others.length > 0) throw new Error('more than one thread window')
  return only
}
/** What opens a folded window again: its bar and its arrow. */
const restoreButtons = (): HTMLElement[] =>
  within(threadWindow()).getAllByRole('button', { name: 'chat.restoreThread' })
const restore = (): Promise<void> => {
  const [first] = restoreButtons()
  if (!first) throw new Error('the window has nothing to open it again')
  return press(first)
}
const isFolded = (window: HTMLElement): boolean =>
  window.dataset.minimized === 'true'
const threadField = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'chat.replyInThread' })
const roomField = (): HTMLElement | null =>
  screen.queryByRole('textbox', { name: 'chat.composer' })
const conversation = (): HTMLElement | null =>
  screen.queryByRole('log', { name: 'chat.timeline' })
const isExpanded = (): boolean =>
  screen.queryByRole('button', { name: 'chat.shrinkThread' }) !== null &&
  conversation() === null
/** A reply of the thread, by its text. */
const reply = (text: string): HTMLElement => {
  const found = screen
    .getAllByRole('article')
    .find(
      each =>
        each.closest('[aria-label="chat.threadTimeline"]') !== null &&
        within(each).queryByText(text) !== null
    )
  if (!found) throw new Error(`no reply « ${text} » in the thread`)
  return found
}

/** The keyboard goes there (Tab, a click): the composers follow the focus. */
const focusOn = (element: HTMLElement | null | undefined): void => {
  act(() => {
    element?.focus()
  })
}
const press = async (button: HTMLElement): Promise<void> => {
  fireEvent.click(button)
  await settle()
}
/** Escape, where the keyboard is. */
const escape = async (init: KeyboardEventInit = {}): Promise<void> => {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
    ...init
  })
  await settle()
}
const typeInto = (field: HTMLElement, value: string): void => {
  focusOn(field)
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

type Mode = 'window' | 'expanded'

/** The thread open in focus: in its window, or in the middle column. */
async function openThread(mode: Mode): Promise<Screen> {
  const rendered = await renderAt(`/rooms/${ROOM}?thread=${ROOT}`)
  if (mode === 'expanded') {
    await press(
      within(threadWindow()).getByRole('button', { name: 'chat.expandThread' })
    )
    expect(isExpanded()).toBe(true)
  } else {
    expect(isFolded(threadWindow())).toBe(false)
  }
  return rendered
}
/** The thread is as `openThread` left it: Escape did not touch it. */
const expectStillOpen = (mode: Mode): void => {
  if (mode === 'expanded') expect(isExpanded()).toBe(true)
  else expect(isFolded(threadWindow())).toBe(false)
}
/** The thread left the focus: folded in its window, the room in the middle. */
const expectLeft = (): void => {
  expect(threadWindows()).toHaveLength(1)
  expect(isFolded(threadWindow())).toBe(true)
  expect(conversation()).not.toBe(null)
}

describe('Escape in a thread expanded into the middle column (#1351, D762)', () => {
  it('gives the middle column back to the conversation of the room', async () => {
    await openThread('expanded')
    focusOn(threadField())

    await escape()

    expect(conversation()).not.toBe(null)
    expect(screen.queryByRole('button', { name: 'chat.shrinkThread' })).toBe(
      null
    )
  })

  it('sends the thread back to its window, folded, not closed', async () => {
    await openThread('expanded')
    focusOn(threadField())

    await escape()

    expect(threadWindows()).toHaveLength(1)
    expect(isFolded(threadWindow())).toBe(true)
  })

  it('puts the caret in the message field of the room', async () => {
    await openThread('expanded')
    focusOn(threadField())

    await escape()

    expect(roomField()).not.toBe(null)
    // The conversation mounts again, and may take the caret a tick later
    await waitFor(() => {
      expect(document.activeElement).toBe(roomField())
    })
  })

  it('keeps the reply the user was writing', async () => {
    await openThread('expanded')
    typeInto(threadField(), 'half a thought')

    await escape()
    expectLeft()
    await restore()

    expect(threadField().textContent).toBe('half a thought')
  })

  it('leaves from a reply of the thread too, not only from its field', async () => {
    await openThread('expanded')
    focusOn(reply('Why not'))
    expect(document.activeElement).toBe(reply('Why not'))

    await escape()

    expectLeft()
  })

  it('leaves from its title too', async () => {
    await openThread('expanded')
    focusOn(screen.getByRole('heading', { name: 'Lunch on Friday?' }))
    expect(document.activeElement?.textContent).toBe('Lunch on Friday?')

    await escape()

    expectLeft()
  })
})

describe('Escape in an open thread window (#1351, D762)', () => {
  it('folds the window, without closing it', async () => {
    await openThread('window')
    focusOn(threadField())

    await escape()

    expect(threadWindows()).toHaveLength(1)
    expect(isFolded(threadWindow())).toBe(true)
  })

  it('leaves the keyboard on the folded window, from where it opens again', async () => {
    await openThread('window')
    focusOn(threadField())

    await escape()

    expect(isFolded(threadWindow())).toBe(true)
    await waitFor(() => {
      expect(restoreButtons()).toContain(document.activeElement)
    })
  })

  it('keeps the reply the user was writing', async () => {
    await openThread('window')
    typeInto(threadField(), 'half a thought')

    await escape()
    expect(isFolded(threadWindow())).toBe(true)
    await restore()

    expect(threadField().textContent).toBe('half a thought')
  })

  it('folds from a reply of the thread too, not only from its field', async () => {
    await openThread('window')
    focusOn(reply('Why not'))

    await escape()

    expect(isFolded(threadWindow())).toBe(true)
  })

  it('folds from the title the window opens on with the keyboard', async () => {
    await openThread('window')
    // Opened by its address: the title has the focus (PaneHeader focusKey)
    expect(
      within(threadWindow()).getByRole('heading', { name: 'Lunch on Friday?' })
    ).toBe(document.activeElement)

    await escape()

    expect(isFolded(threadWindow())).toBe(true)
  })

  it('folds only the window the keyboard is in', async () => {
    await openThread('window')
    mockSearch = new URLSearchParams({ thread: OTHER_ROOT })
    await settle()
    await screen.findByRole('heading', { name: 'Budget' })
    expect(threadWindows()).toHaveLength(2)
    const windowOf = (title: string): HTMLElement => {
      const found = threadWindows().find(
        each => within(each).queryByRole('heading', { name: title }) !== null
      )
      if (!found) throw new Error(`no window titled « ${title} »`)
      return found
    }
    focusOn(
      within(windowOf('Budget')).getByRole('textbox', {
        name: 'chat.replyInThread'
      })
    )

    await escape()

    expect(isFolded(windowOf('Budget'))).toBe(true)
    expect(isFolded(windowOf('Lunch on Friday?'))).toBe(false)
  })

  it('says to the analytics that the window was folded from the keyboard', async () => {
    const { analytics } = await openThread('window')
    focusOn(threadField())

    await escape()

    expect(analytics.events).toContainEqual({
      name: 'thread_window_minimized',
      roomId: ROOM,
      isMinimized: true,
      input: 'keyboard'
    })
  })
})

// Escape keeps the meaning it has: the first press does only that, the thread
// as it was; the next one, back in the thread, leaves it.
describe.each<Mode>(['window', 'expanded'])(
  'Escape with something of its own to close first, thread in its %s',
  mode => {
    /** The first Escape closed what was open; the user is in the reply field. */
    const thenLeaves = async (): Promise<void> => {
      expectStillOpen(mode)
      focusOn(threadField())
      await escape()
      expectLeft()
    }
    const suggestions = (name: string): HTMLElement | null =>
      screen.queryByRole('listbox', { name })

    it.each([
      ['people', '@bo', 'chat.mentionSuggestions'],
      ['rooms', '#gen', 'chat.roomSuggestions'],
      ['emojis', ':smil', 'chat.emojiSuggestions'],
      ['commands', '/gi', 'chat.commandSuggestions']
    ])(
      'closes the list of %s first, then leaves the thread',
      async (_what, typed, list) => {
        await openThread(mode)
        typeInto(threadField(), typed)
        await settle()
        expect(suggestions(list)).not.toBe(null)

        await escape()

        expect(suggestions(list)).toBe(null)
        await thenLeaves()
      }
    )

    it('cancels the correction of a message first, then leaves the thread', async () => {
      await openThread(mode)
      focusOn(threadField())
      fireEvent.keyDown(threadField(), { key: 'ArrowUp' })
      await settle()
      expect(screen.queryByText('chat.editing')).not.toBe(null)

      await escape()

      expect(screen.queryByText('chat.editing')).toBe(null)
      await thenLeaves()
    })

    it('closes the emoji picker first, then leaves the thread', async () => {
      await openThread(mode)
      // The last on the page: the composer of the room comes before a window
      const emoji = screen
        .getAllByRole('button', { name: 'emoji.insert' })
        .at(-1)
      if (!emoji) throw new Error('the reply field has no emoji button')
      await press(emoji)
      const picker = await screen.findByRole('group', { name: 'emoji.picker' })
      focusOn(picker.closest<HTMLElement>('[tabindex]'))

      await escape()

      await waitFor(() => {
        expect(screen.queryByRole('group', { name: 'emoji.picker' })).toBe(null)
      })
      await thenLeaves()
    })

    it('closes the menu of the thread first, then leaves the thread', async () => {
      await openThread(mode)
      await press(screen.getByRole('button', { name: 'chat.moreActions' }))
      const menu = await screen.findByRole('menu')
      focusOn(within(menu).getAllByRole('menuitem')[0])
      expect(menu.contains(document.activeElement)).toBe(true)

      await escape()

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null)
      })
      await thenLeaves()
    })

    it('closes the menu of a reply first, then leaves the thread', async () => {
      await openThread(mode)
      await press(
        within(reply('Why not')).getByRole('button', { name: 'chat.actions' })
      )
      const menu = await screen.findByRole('menu')
      focusOn(within(menu).getAllByRole('menuitem')[0])
      expect(menu.contains(document.activeElement)).toBe(true)

      await escape()

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null)
      })
      await thenLeaves()
    })

    it('closes a dialog of the thread first, then leaves the thread', async () => {
      await openThread(mode)
      await press(
        within(reply('I am in')).getByRole('button', { name: 'chat.actions' })
      )
      await press(await screen.findByRole('menuitem', { name: 'chat.delete' }))
      const dialog = await screen.findByRole('dialog', {
        name: name => name !== 'chat.thread'
      })
      expect(dialog.contains(document.activeElement)).toBe(true)

      await escape()

      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: name => name !== 'chat.thread' })
        ).toBe(null)
      })
      // Nothing was deleted on the way
      expect(reply('I am in')).not.toBe(null)
      await thenLeaves()
    })

    it('ends the selection of messages first, then leaves the thread', async () => {
      await openThread(mode)
      await press(
        within(reply('Why not')).getByRole('button', { name: 'chat.actions' })
      )
      await press(await screen.findByRole('menuitem', { name: 'chat.select' }))
      await waitFor(() => {
        expect(screen.queryByText(/^chat\.selectedMessages/)).not.toBe(null)
      })
      focusOn(screen.getByRole('log', { name: 'chat.threadTimeline' }))

      await escape()

      expect(screen.queryByText(/^chat\.selectedMessages/)).toBe(null)
      await thenLeaves()
    })
  }
)

// Guards: these hold today and must still hold once Escape leaves a thread
describe('Escape that is not for the thread', () => {
  it('leaves an open window alone when the keyboard is in the field of the room', async () => {
    await openThread('window')
    focusOn(roomField())
    expect(document.activeElement).toBe(roomField())

    await escape()

    expect(isFolded(threadWindow())).toBe(false)
  })

  it('leaves an open window alone when the keyboard is in the room list', async () => {
    await openThread('window')
    focusOn(screen.getByRole('button', { name: 'A room of the list' }))

    await escape()

    expect(isFolded(threadWindow())).toBe(false)
  })

  it('leaves an expanded thread alone when the keyboard is in the room list', async () => {
    await openThread('expanded')
    focusOn(screen.getByRole('button', { name: 'A room of the list' }))

    await escape()

    expect(isExpanded()).toBe(true)
  })

  it('leaves a folded window folded, neither opened again nor closed', async () => {
    await openThread('window')
    await press(
      within(threadWindow()).getByRole('button', {
        name: 'chat.minimizeThread'
      })
    )
    focusOn(restoreButtons()[0])
    expect(restoreButtons()).toContain(document.activeElement)

    await escape()

    expect(threadWindows()).toHaveLength(1)
    expect(isFolded(threadWindow())).toBe(true)
  })

  /** Escape as the key of a composition; says what the page was told. */
  const composingEscape = async (
    init: KeyboardEventInit
  ): Promise<KeyboardEvent | undefined> => {
    let seen: KeyboardEvent | undefined
    const see = (event: KeyboardEvent): void => {
      seen = event
    }
    window.addEventListener('keydown', see, true)
    await escape(init)
    window.removeEventListener('keydown', see, true)
    return seen
  }

  it.each<Mode>(['window', 'expanded'])(
    'leaves the thread in its %s alone while a character is being composed (IME)',
    async mode => {
      await openThread(mode)
      const field = threadField()
      typeInto(field, 'にほ')
      fireEvent.compositionStart(field)

      const key = await composingEscape({ isComposing: true })

      expect(key?.isComposing).toBe(true)
      expectStillOpen(mode)
      expect(threadField().textContent).toBe('にほ')
    }
  )

  // Safari reports isComposing false on that key: keyCode 229 is its only
  // signal, as for Enter (ds/imeEnter.ts)
  it('leaves the window alone on the Escape of a composition as Safari reports it', async () => {
    await openThread('window')
    const field = threadField()
    typeInto(field, 'にほ')
    fireEvent.compositionStart(field)

    // oxlint-disable-next-line typescript/no-deprecated -- the only signal of Safari
    const key = await composingEscape({ keyCode: 229 })

    // oxlint-disable-next-line typescript/no-deprecated -- the only signal of Safari
    expect(key?.keyCode).toBe(229)
    expect(isFolded(threadWindow())).toBe(false)
  })
})
