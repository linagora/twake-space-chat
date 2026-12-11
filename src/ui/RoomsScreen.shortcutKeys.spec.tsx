/** @jest-environment jsdom */
// Settings › Shortcuts (Clément, 2026-11-20): keys for the previous and the
// next channel of the room list, in the order the list shows them, and for
// opening and closing a thread. Alt+↑ / Alt+↓ / Alt+T / Alt+Shift+T (Alt+W
// until the review of PR #1392) until the user chooses others. The keys never
// click a row (a voice row would join its call), never act under a modal
// dialog, an open menu or popover, nor on a key a screen already took.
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

import {
  Button,
  Dialog,
  DialogTitle,
  Menu,
  MenuItem,
  Popover
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { SHORTCUT_ACTIONS } from '@/domain/shortcuts'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { resetShortcut, saveShortcut } from './shortcutPreferences'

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
// The room list: the rows on screen, in their order, each marked with its
// room as RoomRow marks it. A click on a row is counted: the keys never click.
let mockRows: string[] = []
const mockRowClicks: string[] = []
jest.mock('./RoomList', () => ({
  RoomList: () => (
    <div data-testid="room-list">
      {mockRows.map((roomId, index) => (
        <button
          key={`${roomId}-${String(index)}`}
          type="button"
          data-select-id={roomId}
          onClick={() => {
            mockRowClicks.push(roomId)
          }}
        >
          {roomId}
        </button>
      ))}
    </div>
  )
}))
// A modal dialog of the app over the screen, when a test opens one
let mockModal = false
const Modal = (): ReactElement | null =>
  mockModal ? (
    <Dialog open aria-labelledby="modal-title" onClose={() => undefined}>
      <DialogTitle id="modal-title">Rename the room</DialogTitle>
    </Dialog>
  ) : null

// A menu or a popover of the app open over the screen (no aria-modal on
// either), when a test opens one
let mockPopup: 'menu' | 'popover' | null = null
const AT_TOP = { top: 0, left: 0 }
const Popup = (): ReactElement | null => {
  if (mockPopup === 'menu')
    return (
      <Menu
        open
        anchorReference="anchorPosition"
        anchorPosition={AT_TOP}
        onClose={() => undefined}
      >
        <MenuItem>Copy</MenuItem>
      </Menu>
    )
  if (mockPopup === 'popover')
    return (
      <Popover
        open
        anchorReference="anchorPosition"
        anchorPosition={AT_TOP}
        onClose={() => undefined}
      >
        <Button>Jump</Button>
      </Popover>
    )
  return null
}

// Whole screens on real use cases: the first test also pays for the modules
jest.setTimeout(120_000)

const ME = '@me:test'
// No colon: the address of a room reads the same, encoded or not
const ALPHA = '!alpha'
const BRAVO = '!bravo'
const CHARLIE = '!charlie'
// A room id as Matrix writes it: its colon is encoded in the address
const DELTA = '!delta:test'
const OLD_ROOT = '$old'
const NEW_ROOT = '$new'

const message = (
  id: string,
  text: string,
  sentAt: number,
  threaded: boolean
): Message =>
  aMessage({
    id,
    text,
    sentAt,
    senderId: '@bob:test',
    senderName: 'Bob',
    thread: threaded ? aThread({ threadId: id, title: text }) : null
  })

interface Screen {
  analytics: InMemoryAnalytics
  unmount: () => void
}

/** The rooms screen at `address`: alpha has two threads, then a plain line. */
async function renderAt(address: string): Promise<Screen> {
  const [pathname = '', query = ''] = address.split('?')
  mockPath = pathname
  mockSearch = new URLSearchParams(query)
  mockLocationState = null
  const oldTopic = message(OLD_ROOT, 'Old topic', 1, true)
  const newTopic = message(NEW_ROOT, 'New topic', 2, true)
  const plain = message('$plain', 'Just a line', 3, false)
  const repository = new InMemoryChatRepository({
    rooms: [ALPHA, BRAVO, CHARLIE, DELTA].map(id =>
      aRoom({ id, name: id, hasName: true })
    ),
    infos: [ALPHA, BRAVO, CHARLIE, DELTA].map(roomId => ({
      roomId,
      name: roomId,
      avatarUrl: null,
      memberCount: 2,
      description: null,
      shareAlias: null,
      notificationLevel: 'all' as const
    })),
    messages: {
      [ALPHA]: [oldTopic, newTopic, plain],
      [BRAVO]: [message('$b', 'Nothing threaded here', 1, false)],
      [CHARLIE]: [message('$c', 'Hello', 1, false)],
      [DELTA]: [message('$d', 'Hi', 1, false)]
    }
  })
  repository.syncState = 'ready'
  repository.seedThread(OLD_ROOT, [
    oldTopic,
    aMessage({ id: '$old-reply', text: 'An old reply', senderName: 'Bob' })
  ])
  repository.seedThread(NEW_ROOT, [
    newTopic,
    aMessage({ id: '$new-reply', text: 'A new reply', senderName: 'Bob' })
  ])
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (): ReactElement => (
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(<RoomsScreen />)}
        <Modal />
        <Popup />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender, unmount } = renderWithTheme(tree())
  // The address the screens wrote is read again, as the router does
  mockRerender = () => {
    rerender(themed(tree()))
  }
  await settle()
  return { analytics, unmount }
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
  mockRows = [ALPHA, BRAVO, CHARLIE]
  mockRowClicks.length = 0
  mockModal = false
  mockPopup = null
})
afterEach(() => {
  act(() => {
    SHORTCUT_ACTIONS.forEach(action => {
      resetShortcut(action)
    })
  })
})

/** A key pressed where the keyboard is (the page itself when nowhere). */
const press = async (init: KeyboardEventInit): Promise<void> => {
  fireEvent.keyDown(document.activeElement ?? document.body, init)
  await settle()
}
const ALT_UP = { key: 'ArrowUp', code: 'ArrowUp', altKey: true }
const ALT_DOWN = { key: 'ArrowDown', code: 'ArrowDown', altKey: true }
const ALT_T = { key: 't', code: 'KeyT', altKey: true }
const CLOSE_THREAD = { key: 'T', code: 'KeyT', altKey: true, shiftKey: true }
// The former default of « Close thread »
const ALT_W = { key: 'w', code: 'KeyW', altKey: true }

/** The room the address shows. */
const shownRoom = (): string | null => {
  const found = /^\/rooms\/([^/]+)/.exec(mockPath)
  return found?.[1] ? decodeURIComponent(found[1]) : null
}
/** The roots of the thread windows on screen, by their text. */
const threadWindows = (): HTMLElement[] =>
  screen.queryAllByRole('dialog', { name: 'chat.thread' })
const hasWindowOf = (rootText: string): boolean =>
  threadWindows().some(window => window.textContent.includes(rootText))

/** The bubble of a message in the conversation (not in a thread window). */
const bubbleInConversation = (text: string): HTMLElement => {
  const bubble = within(screen.getByRole('log', { name: 'chat.timeline' }))
    .getByText(text)
    .closest<HTMLElement>('[data-message]')
  if (!bubble) throw new Error(`no bubble of « ${text} » in the conversation`)
  return bubble
}

describe('the keys of the previous and the next channel', () => {
  it('Alt+↓ opens the room below the one shown, Alt+↑ the one above', async () => {
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)

    await press(ALT_UP)
    await press(ALT_UP)
    expect(shownRoom()).toBe(ALPHA)
  })

  // Visual audit (2026-11-20): the list follows the key, the row of the
  // room opened stays on screen
  it('brings the row of the room it opened into view', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    const scroll = jest.spyOn(Element.prototype, 'scrollIntoView')
    scroll.mockClear()
    try {
      await press(ALT_DOWN)

      expect(shownRoom()).toBe(CHARLIE)
      const row = within(screen.getByTestId('room-list')).getByRole('button', {
        name: CHARLIE
      })
      const scrolledRow = scroll.mock.calls.filter(
        (_call, index) => scroll.mock.contexts[index] === row
      )
      expect(scrolledRow).toContainEqual([{ block: 'nearest' }])
    } finally {
      scroll.mockRestore()
    }
  })

  // Visual audit (2026-11-20): the arrows of the timeline do not swallow it
  it('Alt+↓ with the keyboard on a message of the conversation opens the next room', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    const bubble = bubbleInConversation('Nothing threaded here')
    act(() => {
      bubble.focus()
    })
    expect(document.activeElement).toBe(bubble)

    await press(ALT_DOWN)

    expect(shownRoom()).toBe(CHARLIE)
  })

  it('↓ alone on a message still moves between the messages, and opens no room', async () => {
    await renderAt(`/rooms/${ALPHA}`)
    const first = bubbleInConversation('Old topic')
    act(() => {
      first.focus()
    })
    expect(document.activeElement).toBe(first)

    await press({ key: 'ArrowDown', code: 'ArrowDown' })

    expect(shownRoom()).toBe(ALPHA)
    expect(document.activeElement).toBe(bubbleInConversation('New topic'))
  })

  it('opens the room by its address, never by a click on its row', async () => {
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)

    expect(shownRoom()).toBe(CHARLIE)
    expect(mockRowClicks).toEqual([])
  })

  it('counts the use of the key', async () => {
    const { analytics } = await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'shortcut_used',
        action: 'nextRoom',
        input: 'keyboard'
      })
    )
  })

  it('takes the key, so that Alt+↓ moves no caret in the field', async () => {
    await renderAt(`/rooms/${BRAVO}`)

    expect(fireEvent.keyDown(document.body, ALT_DOWN)).toBe(false)
    await settle()
    expect(shownRoom()).toBe(CHARLIE)

    // Past the last row too, though no room opens
    expect(fireEvent.keyDown(document.body, ALT_DOWN)).toBe(false)
    await settle()
    expect(shownRoom()).toBe(CHARLIE)
  })

  it('leaves the keys of no action to the page: ↓ alone, Alt+K', async () => {
    await renderAt(`/rooms/${BRAVO}`)

    expect(
      fireEvent.keyDown(document.body, { key: 'ArrowDown', code: 'ArrowDown' })
    ).toBe(true)
    expect(
      fireEvent.keyDown(document.body, { key: 'k', code: 'KeyK', altKey: true })
    ).toBe(true)
    await settle()
    expect(shownRoom()).toBe(BRAVO)
  })

  it('counts nothing when the key had nothing to do', async () => {
    const { analytics } = await renderAt(`/rooms/${CHARLIE}`)

    await press(ALT_DOWN)
    await press(ALT_T)
    await press(CLOSE_THREAD)

    expect(
      analytics.events.filter(event => event.name === 'shortcut_used')
    ).toEqual([])
  })

  it('from a room the list does not show (a folded section), Alt+↓ opens the first row, Alt+↑ the last', async () => {
    mockRows = [ALPHA, CHARLIE]
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(ALPHA)

    mockPath = `/rooms/${BRAVO}`
    await settle()
    await press(ALT_UP)
    expect(shownRoom()).toBe(CHARLIE)
  })

  it('reads and writes a Matrix room id in the address, its colon encoded', async () => {
    mockRows = [ALPHA, DELTA, CHARLIE]
    await renderAt(`/rooms/${encodeURIComponent(DELTA)}`)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)

    await press(ALT_UP)
    expect(mockPath).toBe(`/rooms/${encodeURIComponent(DELTA)}`)
  })

  it('does nothing once the rooms screen is gone', async () => {
    const { unmount } = await renderAt(`/rooms/${BRAVO}`)

    unmount()
    fireEvent.keyDown(document.body, ALT_DOWN)

    expect(shownRoom()).toBe(BRAVO)
  })

  it('with no room shown, Alt+↓ opens the first row', async () => {
    await renderAt('/')

    await press(ALT_DOWN)

    expect(shownRoom()).toBe(ALPHA)
  })

  it('with no room shown, Alt+↑ opens the last row', async () => {
    await renderAt('/')

    await press(ALT_UP)

    expect(shownRoom()).toBe(CHARLIE)
  })

  it('works with the caret in the message field of the room', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    act(() => {
      screen.getByRole('textbox', { name: 'chat.composer' }).focus()
    })

    await press(ALT_DOWN)

    expect(shownRoom()).toBe(CHARLIE)
  })

  it('does nothing past the last row, nor before the first', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)

    await press(ALT_UP)
    await press(ALT_UP)
    expect(shownRoom()).toBe(ALPHA)
    await press(ALT_UP)
    expect(shownRoom()).toBe(ALPHA)
  })

  it('counts a room shown twice (a favourite in its space) once: every room once, then the end', async () => {
    mockRows = [ALPHA, BRAVO, ALPHA, CHARLIE]
    await renderAt('/')

    const visited: (string | null)[] = []
    for (let step = 0; step < 4; step += 1) {
      await press(ALT_DOWN)
      visited.push(shownRoom())
    }

    // Three moves, then the last row stays: no room twice, no loop
    expect(new Set(visited.slice(0, 3))).toEqual(
      new Set([ALPHA, BRAVO, CHARLIE])
    )
    expect(visited[3]).toBe(visited[2])
  })

  it('does nothing, and breaks nothing, while no room list is on screen', async () => {
    mockRows = []
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)
    await press(ALT_UP)
    expect(shownRoom()).toBe(BRAVO)

    // The list back on screen, the key works again
    mockRows = [ALPHA, BRAVO, CHARLIE]
    await settle()
    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)
  })

  it('follows the key the user chose: Alt+N, and no longer Alt+↓', async () => {
    act(() => {
      saveShortcut('nextRoom', {
        code: 'KeyN',
        mod: false,
        alt: true,
        shift: false
      })
    })
    await renderAt(`/rooms/${ALPHA}`)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(ALPHA)

    await press({ key: 'n', code: 'KeyN', altKey: true })
    expect(shownRoom()).toBe(BRAVO)
  })

  it('leaves a key another screen already handled', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    const handled = new KeyboardEvent('keydown', {
      ...ALT_DOWN,
      bubbles: true,
      cancelable: true
    })
    handled.preventDefault()

    act(() => {
      document.body.dispatchEvent(handled)
    })
    await settle()
    expect(shownRoom()).toBe(BRAVO)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)
  })

  // MUI's Menu and Popover say nothing of it (no aria-modal): review of PR
  // #1392. The key comes from the page, past what the menu does with it.
  it.each<['menu' | 'popover']>([['menu'], ['popover']])(
    'does nothing while a %s is open, and works again once it is closed',
    async popup => {
      mockPopup = popup
      await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
      // The popup hides the rest of the page from assistive technologies
      const windowsBehind = (): HTMLElement[] =>
        screen.queryAllByRole('dialog', { name: 'chat.thread', hidden: true })
      expect(windowsBehind()).toHaveLength(1)

      fireEvent.keyDown(document.body, CLOSE_THREAD)
      fireEvent.keyDown(document.body, ALT_DOWN)
      await settle()
      // Both keys at once: the room shown, the windows left
      expect({ room: shownRoom(), windows: windowsBehind().length }).toEqual({
        room: ALPHA,
        windows: 1
      })

      mockPopup = null
      await settle()
      await press(ALT_DOWN)
      expect(shownRoom()).toBe(BRAVO)
    }
  )

  // As a room picked in Spotchat (D509): a room to write in
  it('opens the room with the caret in its message field', async () => {
    await renderAt(`/rooms/${ALPHA}`)

    await press(ALT_DOWN)

    expect(shownRoom()).toBe(BRAVO)
    expect(mockLocationState).toEqual(
      expect.objectContaining({ compose: true })
    )
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('textbox', { name: 'chat.composer' })
      )
    })
  })

  it('does nothing while a modal dialog is open', async () => {
    mockModal = true
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_DOWN)
    expect(shownRoom()).toBe(BRAVO)

    mockModal = false
    await settle()
    await press(ALT_DOWN)
    expect(shownRoom()).toBe(CHARLIE)
  })
})

describe('the keys of the threads', () => {
  it('Alt+T opens the window of the newest thread of the room', async () => {
    const { analytics } = await renderAt(`/rooms/${ALPHA}`)
    expect(threadWindows()).toHaveLength(0)

    await press(ALT_T)

    expect(threadWindows()).toHaveLength(1)
    expect(hasWindowOf('New topic')).toBe(true)
    expect(mockSearch.get('thread')).toBe(NEW_ROOT)
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'shortcut_used', action: 'openThread' })
    )
  })

  it('Alt+T while the room is still loading does nothing, and breaks nothing', async () => {
    await renderAt(`/rooms/${BRAVO}`)
    const errors: unknown[] = []
    const onError = (event: ErrorEvent): void => {
      errors.push(event.error)
    }
    window.addEventListener('error', onError)

    // Another room opened, its messages not read yet: the key comes first
    act(() => {
      mockPath = `/rooms/${ALPHA}`
      mockRerender()
    })
    const taken = !fireEvent.keyDown(document.body, ALT_T)
    await settle()
    window.removeEventListener('error', onError)

    expect(taken).toBe(true)
    expect(errors).toEqual([])
    expect(threadWindows()).toHaveLength(0)
  })

  it('Alt+T does nothing in a room without a thread', async () => {
    await renderAt(`/rooms/${BRAVO}`)

    await press(ALT_T)

    expect(threadWindows()).toHaveLength(0)
    expect(mockSearch.get('thread')).toBeNull()
    expect(shownRoom()).toBe(BRAVO)
  })

  it('Alt+Shift+T closes the window opened last, as its close button does, then the one before', async () => {
    const { analytics } = await renderAt(`/rooms/${ALPHA}?thread=${OLD_ROOT}`)
    expect(hasWindowOf('Old topic')).toBe(true)
    await press(ALT_T)
    expect(threadWindows()).toHaveLength(2)

    await press(CLOSE_THREAD)
    expect(threadWindows()).toHaveLength(1)
    expect(hasWindowOf('New topic')).toBe(false)
    expect(hasWindowOf('Old topic')).toBe(true)
    expect(mockSearch.get('thread')).toBeNull()
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'shortcut_used', action: 'closeThread' })
    )

    await press(CLOSE_THREAD)
    expect(threadWindows()).toHaveLength(0)

    // Nothing left to close: nothing happens
    await press(CLOSE_THREAD)
    expect(threadWindows()).toHaveLength(0)
    expect(shownRoom()).toBe(ALPHA)
  })

  // Visual audit (2026-11-20): after Alt+W the keyboard was on the page
  // (BODY); it goes back to the root of the thread, as with the close button
  it('the close button puts the keyboard back on the root of the thread in the conversation', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    const root = bubbleInConversation('New topic')
    expect(document.activeElement).not.toBe(root)

    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'chat.thread' })).getByRole(
        'button',
        {
          name: 'common.close'
        }
      )
    )
    await settle()

    expect(threadWindows()).toHaveLength(0)
    expect(document.activeElement).toBe(bubbleInConversation('New topic'))
  })

  it('Alt+Shift+T puts the keyboard back on the root of the thread in the conversation', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    const root = bubbleInConversation('New topic')
    expect(document.activeElement).not.toBe(root)

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(0)
    expect(document.activeElement).toBe(bubbleInConversation('New topic'))
  })

  it('no longer closes a window with Alt+W, its former key', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)

    await press(ALT_W)

    expect(threadWindows()).toHaveLength(1)
  })

  // Review of PR #1392: the window the user is in, not the newest one
  it('Alt+Shift+T with the keyboard in the older of two windows closes that one', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${OLD_ROOT}`)
    await press(ALT_T)
    expect(threadWindows()).toHaveLength(2)
    const older = threadWindows().find(window =>
      window.textContent.includes('Old topic')
    )
    const inOlder = older?.querySelector<HTMLElement>(
      '[contenteditable="true"], textarea, button'
    )
    act(() => {
      inOlder?.focus()
    })
    expect(document.activeElement).toBe(inOlder)

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(1)
    expect(hasWindowOf('Old topic')).toBe(false)
    expect(hasWindowOf('New topic')).toBe(true)
  })

  it('Alt+Shift+T in a thread expanded into the middle column closes that thread, not the other window', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${OLD_ROOT}`)
    await press(ALT_T)
    const older = threadWindows().find(window =>
      window.textContent.includes('Old topic')
    )
    if (!older) throw new Error('no window of the older thread')
    fireEvent.click(
      within(older).getByRole('button', { name: 'chat.expandThread' })
    )
    await settle()
    // Expanded: the thread in place of the conversation
    expect(
      screen.queryByRole('button', { name: 'chat.shrinkThread' })
    ).not.toBe(null)
    expect(screen.queryByRole('log', { name: 'chat.timeline' })).toBe(null)
    const inExpanded = screen
      .getAllByRole('textbox', { name: 'chat.replyInThread' })
      .find(field => !field.closest('[role="dialog"]'))
    if (!inExpanded) throw new Error('no reply field in the expanded thread')
    act(() => {
      inExpanded.focus()
    })
    expect(document.activeElement).toBe(inExpanded)

    await press(CLOSE_THREAD)

    expect(screen.queryByRole('button', { name: 'chat.shrinkThread' })).toBe(
      null
    )
    expect(screen.queryByRole('log', { name: 'chat.timeline' })).not.toBe(null)
    expect(threadWindows()).toHaveLength(1)
    expect(hasWindowOf('New topic')).toBe(true)
  })

  it('Alt+Shift+T closes a thread window while the keyboard is in it', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    const [window] = threadWindows()
    act(() => {
      window
        ?.querySelector<HTMLElement>(
          '[contenteditable="true"], textarea, button'
        )
        ?.focus()
    })

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(0)
  })

  it('Alt+Shift+T pressed in the thread window puts the keyboard on the root of the thread in the conversation', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    const [window] = threadWindows()
    const inWindow = window?.querySelector<HTMLElement>(
      '[contenteditable="true"], textarea, button'
    )
    act(() => {
      inWindow?.focus()
    })
    expect(document.activeElement).toBe(inWindow)

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(0)
    expect(document.activeElement).toBe(bubbleInConversation('New topic'))
  })

  it('Alt+Shift+T pressed with the keyboard on nothing (the page) puts it on the root of the thread in the conversation', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    act(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    expect(document.activeElement).toBe(document.body)

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(0)
    expect(document.activeElement).toBe(bubbleInConversation('New topic'))
  })

  it('Alt+Shift+T pressed in the message field of the conversation closes the window and leaves the keyboard in the field', async () => {
    await renderAt(`/rooms/${ALPHA}?thread=${NEW_ROOT}`)
    const field = screen
      .getAllByRole('textbox', { name: 'chat.composer' })
      .find(box => !box.closest('[role="dialog"]'))
    if (!field) throw new Error('no message field in the conversation')
    act(() => {
      field.focus()
    })
    expect(document.activeElement).toBe(field)

    await press(CLOSE_THREAD)

    expect(threadWindows()).toHaveLength(0)
    expect(document.activeElement).toBe(field)
  })
})
