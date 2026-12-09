/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  useEffect,
  type ReactElement,
  type ReactNode
} from 'react'

import { getFeedbackService } from '@/app/errorReporting'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { RoomsScreen } from './RoomsScreen'

// react-router 8 is ES modules only (it reads import.meta), which Jest cannot
// run as CommonJS. This stands in for it: a path is matched against the
// patterns of the <Route> elements, the paths of RoomsScreen being the ones
// under test.
let mockPath = '/'
// The query of the address; `setSearchParams` writes it back, as the router
let mockSearch = new URLSearchParams()
// The entries of the browser history, the last one on screen: Back goes to
// the one before it
let mockHistory: string[] = []
function mockAddress(): string {
  const query = mockSearch.toString()
  return query ? `${mockPath}?${query}` : mockPath
}
// A new address is a new entry, unless it is the one on screen, as the router
function mockVisit(replace = false): void {
  const address = mockAddress()
  if (replace) mockHistory[mockHistory.length - 1] = address
  else if (mockHistory.at(-1) !== address) mockHistory.push(address)
}
function mockSetSearchParams(
  update:
    | URLSearchParams
    | Record<string, string>
    | ((params: URLSearchParams) => URLSearchParams),
  options?: { replace?: boolean }
): void {
  mockSearch =
    typeof update === 'function'
      ? update(new URLSearchParams(mockSearch))
      : new URLSearchParams(update)
  mockVisit(options?.replace)
}
function mockMatch(pattern: string): Record<string, string> | null {
  const names: string[] = []
  const source = pattern
    .replace(/\/\*$/, '(?:/(.*))?')
    .replace(/:(\w+)/g, (_, name: string) => {
      names.push(name)
      return '([^/]+)'
    })
  // The rest of the path, as the router names it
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
    useLocation: () => ({ pathname: mockPath }),
    useSearchParams: () => [mockSearch, mockSetSearchParams],
    useMatch: (pattern: string) => {
      const params = mockMatch(pattern)
      return params ? { params } : null
    },
    useNavigate: () => () => undefined
  }
})

// The feedback is enabled: whatever shell the route picks, the service exists
jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: () => ({}),
  FeedbackBarButton: () => <button data-testid="twake-feedback-button" />
}))
jest.mock('@linagora/twake-react-new-version', () => ({
  NewVersionDialog: () => null
}))
jest.mock('@linagora/twake-bar', () => ({
  SdkProvider: ({ children }: { children: unknown }) => children,
  TwakeBar: ({ slots }: { slots?: { right?: unknown } }) => (
    <header role="banner">{slots?.right as never}</header>
  )
}))
jest.mock('@linagora/twake-icons', () => ({
  Discuss: null,
  People: null,
  Setting: null,
  Icon: () => null
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockSaveCallRingRule = jest.fn(() => Promise.resolve())
// What the screen tells the analytics (every user action is an event)
const mockTrackUiAction = jest.fn()
const mockTrackProfileOpened = jest.fn()
const mockTrackThreadOpened = jest.fn()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: mockTrackUiAction },
      contacts: {},
      settings: {},
      profile: { trackProfileOpened: mockTrackProfileOpened },
      threads: { trackThreadOpened: mockTrackThreadOpened },
      notifications: {
        saveCallRingRule: mockSaveCallRingRule,
        saveAssistantRequestRule: jest.fn(() => Promise.resolve())
      }
    },
    accountKey: 'account',
    userId: '@alice:localhost',
    platform: null
  })
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: jest.fn(), state: { status: 'loading' } })
}))
// The shells are what the test is about; the panes they frame are not
jest.mock('@/ds/AppBar/AppBar', () => ({
  AppBar: ({ feedback }: { feedback?: unknown }) => (
    <header role="banner">{feedback as never}</header>
  )
}))
jest.mock('@/ds/BottomNav/BottomNav', () => ({ BottomNav: () => null }))
jest.mock('@/ds/IconAction/IconAction', () => ({ IconAction: () => null }))
jest.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: () => ({ data: undefined }),
  // The key of « Open thread » reads the cache at the press (useOpenThreadKey)
  useQueryClient: () => ({
    getQueryData: () => undefined,
    invalidateQueries: () => Promise.resolve()
  }),
  useQueries: () => [],
  useMutation: () => ({ reset: () => undefined, mutate: () => undefined })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
// A first-run dialog, modal: it would hide the screen under test
jest.mock('./PersonalizeDialog', () => ({ PersonalizeDialog: () => null }))
jest.mock('./StatusDialog', () => ({ StatusDialog: () => null }))
jest.mock('./ActivityScreen', () => ({
  ActivityScreen: () => <div data-testid="activity" />
}))
jest.mock('./AnalyticsConsentBar', () => ({
  AnalyticsConsentBar: () => null,
  PageViews: () => null
}))
jest.mock('./calls/EmbedCall', () => ({ EmbedCall: () => null }))
// The window of a call away from its room (D571)
jest.mock('./calls/FloatingCall', () => ({ FloatingCall: () => null }))
jest.mock('./calls/IncomingCallBanner', () => ({
  IncomingCallBanner: () => null
}))
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
}))
jest.mock('./calls/CallFailedNotice', () => ({ CallFailedNotice: () => null }))
// The room of the call the user is in, null outside one: being in the call of
// a room follows from it, as in the app
let mockCallRoomId: string | null = null
jest.mock('./calls/useCall', () => ({
  useIsInCall: (roomId: string) => mockCallRoomId === roomId,
  useCallRoomId: () => mockCallRoomId,
  useFrameState: () => 'none'
}))
jest.mock('./AssistantQuestionHost', () => ({
  AssistantQuestionHost: () => null
}))
// The conversation: its header buttons, its authors and threads, the toggle
// of the list and the composer, as the props it gets let it draw them
jest.mock('./ChatPane', () => ({
  ChatPane: ({
    roomId,
    isAwayFromFrame,
    focusEventId,
    isListFolded,
    onToggleInfo,
    onSearch,
    onShowPins,
    onToggleList,
    onOpenProfile,
    onOpenThread
  }: {
    roomId: string
    isAwayFromFrame: boolean
    focusEventId: string | null
    isListFolded: boolean
    onToggleInfo: () => void
    onSearch: () => void
    onShowPins: () => void
    onToggleList: () => void
    onOpenProfile: (userId: string, source: 'author') => void
    onOpenThread: (threadId: string) => void
  }) => (
    <div
      data-testid="chat-pane"
      data-room={roomId}
      data-away={String(isAwayFromFrame)}
      data-focus={focusEventId ?? ''}
    >
      <button type="button" onClick={onToggleInfo}>
        Room info
      </button>
      <button type="button" onClick={onSearch}>
        Search in the room
      </button>
      <button type="button" onClick={onShowPins}>
        Pinned messages
      </button>
      <button type="button" aria-pressed={isListFolded} onClick={onToggleList}>
        Hide the room list
      </button>
      <button
        type="button"
        onClick={() => {
          onOpenProfile('@bob:localhost', 'author')
        }}
      >
        Bob
      </button>
      <button
        type="button"
        onClick={() => {
          onOpenThread('$root')
        }}
      >
        Open the thread
      </button>
    </div>
  )
}))
jest.mock('./ContactsScreen', () => ({
  ContactsScreen: () => null,
  ContactsList: () => <div data-testid="contacts" />
}))
// Create and its flows, each a chunk of its own
// The languages the idle prefetch was asked for
const mockPrefetched: unknown[] = []
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  prefetchPanels: (lang?: unknown) => {
    mockPrefetched.push(lang)
    return () => undefined
  },
  CreatePage: () => <h1>Create</h1>,
  CreateRoomView: ({ kind }: { kind: string }) => <h1>{`Create ${kind}`}</h1>,
  CreateRoomScreen: () => null
}))
jest.mock('./DeviceVerificationDialog', () => ({
  DeviceVerificationDialog: () => null
}))
jest.mock('./EmbedHistory', () => ({ EmbedHistory: () => null }))
jest.mock('./EmbedBadges', () => ({ EmbedBadges: () => null }))
jest.mock('./EmbedNotifications', () => ({
  EmbedNotifications: () => null
}))
// The info of a room asks for its members, media, links… once shown: each
// room it was shown for is kept here
const mockInfoAskedFor: string[] = []
jest.mock('./InfoPanel', () => ({
  InfoPanel: ({
    roomId,
    startsSearching,
    startsWithPins,
    onClose
  }: {
    roomId: string
    startsSearching: boolean
    startsWithPins: boolean
    onClose: () => void
  }) => {
    useEffect(() => {
      mockInfoAskedFor.push(roomId)
    }, [roomId])
    return (
      <aside aria-label={`Info of ${roomId}`}>
        {startsSearching ? <input type="search" aria-label="Search" /> : null}
        {startsWithPins ? <h2>Pinned</h2> : null}
        <button type="button" onClick={onClose}>
          Close the info
        </button>
      </aside>
    )
  }
}))
jest.mock('./NotificationsWatcher', () => ({
  NotificationsWatcher: () => null
}))
// The composer of Twake Mail (D65), there to open over every screen
jest.mock('./MailCompose', () => ({
  ...jest.requireActual<object>('./MailCompose'),
  MailComposeHost: () => <div data-testid="mail-compose-host" />
}))
jest.mock('./ProfilePanel', () => ({
  ProfilePanel: ({
    userId,
    onClose
  }: {
    userId: string
    onClose: () => void
  }) => (
    <aside aria-label={`Profile of ${userId}`}>
      <button type="button" onClick={onClose}>
        Close the profile
      </button>
    </aside>
  )
}))
jest.mock('./RoomList', () => ({
  RoomList: () => <div data-testid="room-list" />
}))
jest.mock('./QuickSwitcher', () => ({
  QuickSwitcher: () => <div data-testid="quick-switcher" />
}))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('./SettingsScreen', () => ({ SettingsScreen: () => null }))
jest.mock('./ThreadPanel', () => ({
  ThreadPanel: ({
    roomId,
    threadId,
    onToggleExpanded
  }: {
    roomId: string
    threadId: string
    onToggleExpanded: () => void
  }) => (
    <section
      aria-label={`Thread ${threadId} of ${roomId}`}
      data-testid="thread"
    >
      <button type="button" onClick={onToggleExpanded}>
        Expand the thread
      </button>
    </section>
  )
}))

// jsdom lays nothing out: every element counts as shown
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
})

function renderAt(path: string): (next: string) => void {
  const go = (to: string): void => {
    const [pathname = '', query = ''] = to.split('?')
    mockPath = pathname
    mockSearch = new URLSearchParams(query)
    mockVisit()
  }
  mockHistory = []
  go(path)
  const { rerender } = renderWithTheme(<RoomsScreen />)
  // The user goes to another address: a row of the list, a link
  return next => {
    go(next)
    rerender(themed(<RoomsScreen />))
  }
}

// jsdom has no User Timing: the mark of the time to open a room
beforeEach(() => {
  performance.mark = () => ({}) as PerformanceMark
  performance.clearMarks = () => undefined
})

// Need of 2026-11-22: the idle prefetch (D534) also fetches the emoji names,
// those of the language shown: the screen tells it which
it('asks the idle prefetch for the language of the app', () => {
  mockPrefetched.length = 0

  renderAt('/rooms/!room:localhost')

  expect(mockPrefetched).toEqual(['en'])
})

describe('RoomsScreen feedback button', () => {
  beforeEach(() => {
    jest.mocked(getFeedbackService).mockReturnValue({
      attach: jest.fn(() => jest.fn()),
      setColorScheme: jest.fn()
    })
  })

  it('is in the app bar of the standalone room, no longer floating', () => {
    renderAt('/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane')).not.toBe(null)
    expect(
      within(screen.getByRole('banner')).getByTestId('twake-feedback-button')
    ).not.toBe(null)
  })

  it('the frame holds the quick switcher, whatever replaces the list', () => {
    renderAt('/rooms/!room:localhost')

    expect(screen.getByTestId('quick-switcher')).not.toBe(null)
  })

  it('is never in the room embedded in Twake Space, which has its own', () => {
    renderAt('/embed/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane')).not.toBe(null)
    expect(screen.queryByTestId('twake-feedback-button')).toBe(null)
    expect(screen.queryByTestId('quick-switcher')).toBe(null)
  })
})

describe('RoomsScreen and the composer of Twake Mail', () => {
  it('holds it in Chat on its own', () => {
    renderAt('/rooms/!room:localhost')

    expect(screen.queryByTestId('mail-compose-host')).not.toBe(null)
  })

  // « Send an e-mail » opens it in the dialog inside Twake Space too, on its
  // overlay (D111), no longer a tab (reverses that part of D65)
  it('holds it inside Twake Space too', () => {
    renderAt('/embed/rooms/!room:localhost')

    expect(screen.queryByTestId('mail-compose-host')).not.toBe(null)
  })
})

describe('RoomsScreen and the ring of calls', () => {
  it('writes the push rule of the ring inside Twake Space too (D106)', () => {
    mockSaveCallRingRule.mockClear()

    renderAt('/embed/rooms/!room:localhost')

    expect(mockSaveCallRingRule).toHaveBeenCalled()
  })
})

// Issue #1446: an address with a broken escape, from a link of a message,
// names no room the app knows; it never takes the app to its crash screen
describe('RoomsScreen at an address with a broken escape (#1446)', () => {
  it('keeps the frame of Chat at /rooms/%E0', () => {
    expect(() => renderAt('/rooms/%E0')).not.toThrow()

    expect(screen.getByTestId('quick-switcher')).not.toBe(null)
  })

  it('keeps the room of Twake Space at /embed/rooms/%E0', () => {
    expect(() => renderAt('/embed/rooms/%E0')).not.toThrow()
  })

  it('opens a room again once the address names one', () => {
    const goTo = renderAt('/rooms/%E0')

    goTo('/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!room:localhost')
  })
})

describe('RoomsScreen during a call (D195)', () => {
  afterEach(() => {
    mockCallRoomId = null
  })

  it('shows the room of the call inside Twake Space, whichever it is', () => {
    mockCallRoomId = '!call:localhost'

    renderAt('/embed/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!call:localhost')
  })

  it('keeps the room of the address in Chat on its own', () => {
    mockCallRoomId = '!call:localhost'

    renderAt('/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!room:localhost')
  })
})

describe('RoomsScreen when the user moves to another room', () => {
  beforeEach(() => {
    mockInfoAskedFor.length = 0
  })

  it('opens the other room on its conversation, its info never asked for', () => {
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))
    expect(
      screen.getByRole('complementary', { name: 'Info of !a:localhost' })
    ).not.toBe(null)

    goTo('/rooms/!b:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!b:localhost')
    expect(screen.queryByRole('complementary')).toBe(null)
    expect(mockInfoAskedFor).not.toContain('!b:localhost')
  })

  it('opens a room left with its info open on its conversation when the user comes back', () => {
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))
    goTo('/rooms/!b:localhost')

    goTo('/rooms/!a:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!a:localhost')
    expect(
      screen.queryByRole('complementary', { name: 'Info of !a:localhost' })
    ).toBe(null)
    expect(mockInfoAskedFor.filter(id => id === '!a:localhost')).toHaveLength(1)
  })

  it('opens the room on its search when the Search tile of a person asks', () => {
    const goTo = renderAt('/rooms/!a:localhost')

    goTo('/rooms/!b:localhost?search=1')

    const info = screen.getByRole('complementary', {
      name: 'Info of !b:localhost'
    })
    expect(info.querySelector('input[type="search"]')).not.toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!b:localhost')
  })

  it('leaves no search address for Back once the search of a person opened', () => {
    const goTo = renderAt('/rooms/!a:localhost')

    goTo('/rooms/!b:localhost?search=1&user=@bob:localhost')

    // Back goes to the room before, not to the address that asked
    expect(mockHistory).toEqual(['/rooms/!a:localhost', '/rooms/!b:localhost'])
  })
})

// The address after what the screen wrote in it: the router renders again
function stay(goTo: (next: string) => void): void {
  goTo(`${mockPath}?${mockSearch.toString()}`)
}

// The toggle of the list says whether the list is folded
function isListFolded(): boolean {
  return (
    screen
      .getByRole('button', { name: 'Hide the room list' })
      .getAttribute('aria-pressed') === 'true'
  )
}

// A phone, where one pane shows; on a large screen too narrow for the list,
// the conversation and the side pane, the pane floats (every query matches)
function matchEveryMedia(): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })
}

describe('RoomsScreen in a room', () => {
  const noMatchMedia = window.matchMedia
  beforeEach(() => {
    jest.clearAllMocks()
    mockInfoAskedFor.length = 0
  })
  afterEach(() => {
    mockCallRoomId = null
    window.matchMedia = noMatchMedia
  })

  it('opens the info on its search from the search of the header', () => {
    renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Search in the room' }))

    const info = screen.getByRole('complementary', {
      name: 'Info of !a:localhost'
    })
    expect(info.querySelector('input[type="search"]')).not.toBe(null)
  })

  it('opens the info on the pinned messages from the pin of the header', () => {
    renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Pinned messages' }))

    expect(screen.getByRole('heading', { name: 'Pinned' })).not.toBe(null)
  })

  it('closes the info by its button in the header, and says so to the analytics', () => {
    renderAt('/rooms/!a:localhost')
    const toggle = screen.getByRole('button', { name: 'Room info' })

    fireEvent.click(toggle)
    fireEvent.click(toggle)

    expect(
      screen.queryByRole('complementary', { name: 'Info of !a:localhost' })
    ).toBe(null)
    expect(mockTrackUiAction.mock.calls).toEqual([
      [
        {
          name: 'info_panel_toggled',
          roomId: '!a:localhost',
          isOpen: true,
          input: 'pointer'
        }
      ],
      [
        {
          name: 'info_panel_toggled',
          roomId: '!a:localhost',
          isOpen: false,
          input: 'pointer'
        }
      ]
    ])
  })

  it('closes the info by its own close button', () => {
    renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))

    fireEvent.click(screen.getByRole('button', { name: 'Close the info' }))

    expect(
      screen.queryByRole('complementary', { name: 'Info of !a:localhost' })
    ).toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!a:localhost')
  })

  it('shows the profile of `?user=` in the side pane, beside the conversation', () => {
    renderAt('/rooms/!a:localhost?user=@bob:localhost')

    expect(
      screen.getByRole('complementary', { name: 'Profile of @bob:localhost' })
    ).not.toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!a:localhost')
  })

  it('opens the profile of an author of the conversation, and says so to the analytics', () => {
    const goTo = renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Bob' }))
    stay(goTo)

    expect(mockSearch.get('user')).toBe('@bob:localhost')
    expect(
      screen.getByRole('complementary', { name: 'Profile of @bob:localhost' })
    ).not.toBe(null)
    expect(mockTrackProfileOpened).toHaveBeenCalledWith(
      '!a:localhost',
      'author',
      'pointer'
    )
  })

  it('closes the profile, and the message and search it came with', () => {
    const goTo = renderAt(
      '/rooms/!a:localhost?user=@bob:localhost&event=$e&q=hello'
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close the profile' }))
    stay(goTo)

    expect(mockSearch.get('user')).toBe(null)
    expect(mockSearch.get('event')).toBe(null)
    expect(mockSearch.get('q')).toBe(null)
    expect(
      screen.queryByRole('complementary', { name: 'Profile of @bob:localhost' })
    ).toBe(null)
  })

  it('keeps the info under a profile opened from it, back when the profile closes', () => {
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))
    goTo('/rooms/!a:localhost?user=@bob:localhost')
    expect(
      screen.queryByRole('complementary', { name: 'Info of !a:localhost' })
    ).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: 'Close the profile' }))
    stay(goTo)

    expect(
      screen.getByRole('complementary', { name: 'Info of !a:localhost' })
    ).not.toBe(null)
    expect(mockInfoAskedFor).toEqual(['!a:localhost'])
  })

  it('goes to the message of `?event=` in the conversation', () => {
    renderAt('/rooms/!a:localhost?event=$e')

    expect(screen.getByTestId('chat-pane').dataset.focus).toBe('$e')
  })

  it('opens a thread of the conversation in its window, and says so to the analytics', () => {
    const goTo = renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Open the thread' }))
    stay(goTo)

    expect(mockSearch.get('thread')).toBe('$root')
    expect(
      screen.getByRole('region', { name: 'Thread $root of !a:localhost' })
    ).not.toBe(null)
    expect(mockTrackThreadOpened).toHaveBeenCalledWith(
      '!a:localhost',
      'pointer'
    )
  })

  it('shows the message of a `?thread=` link in its thread, not in the conversation', () => {
    renderAt('/rooms/!a:localhost?thread=$root&event=$e')

    expect(
      screen.getByRole('region', { name: 'Thread $root of !a:localhost' })
    ).not.toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.focus).toBe('')
  })

  it('keeps the thread window open when the user moves to another room (D3)', () => {
    const goTo = renderAt('/rooms/!a:localhost?thread=$root')

    goTo('/rooms/!b:localhost')

    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!b:localhost')
    expect(
      screen.getByRole('region', { name: 'Thread $root of !a:localhost' })
    ).not.toBe(null)
  })

  it('shows an expanded thread in place of the conversation of its room (D406)', () => {
    renderAt('/rooms/!a:localhost?thread=$root')

    fireEvent.click(screen.getByRole('button', { name: 'Expand the thread' }))

    const main = screen.getByRole('main', { name: 'regions.main' })
    expect(main.contains(screen.getByTestId('thread'))).toBe(true)
    expect(screen.queryByTestId('chat-pane')).toBe(null)
  })

  it('sends an expanded thread back to its window in another room', () => {
    const goTo = renderAt('/rooms/!a:localhost?thread=$root')
    fireEvent.click(screen.getByRole('button', { name: 'Expand the thread' }))

    goTo('/rooms/!b:localhost')

    const main = screen.getByRole('main', { name: 'regions.main' })
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!b:localhost')
    expect(main.contains(screen.getByTestId('thread'))).toBe(false)
  })

  it('sends an expanded thread back to its window when Create opens', () => {
    const goTo = renderAt('/rooms/!a:localhost?thread=$root')
    fireEvent.click(screen.getByRole('button', { name: 'Expand the thread' }))

    goTo('/rooms/!a:localhost/new')

    const main = screen.getByRole('main', { name: 'regions.main' })
    expect(main.contains(screen.getByRole('heading', { name: 'Create' }))).toBe(
      true
    )
    expect(main.contains(screen.getByTestId('thread'))).toBe(false)
  })

  it('opens Create in the main view, the room list beside it (D326)', () => {
    renderAt('/rooms/!a:localhost/new')

    expect(screen.getByRole('heading', { name: 'Create' })).not.toBe(null)
    expect(screen.getByTestId('room-list')).not.toBe(null)
    expect(screen.queryByTestId('chat-pane')).toBe(null)
  })

  it('opens the flow of a kind of Create in the main view', () => {
    renderAt('/rooms/!a:localhost/new/feed')

    expect(screen.getByRole('heading', { name: 'Create feed' })).not.toBe(null)
    expect(screen.queryByTestId('chat-pane')).toBe(null)
  })

  it('shows no side pane on Create, even with a profile in the address', () => {
    renderAt('/rooms/!a:localhost/new?user=@bob:localhost')

    expect(screen.queryByRole('complementary')).toBe(null)
  })

  it('shows the room list beside the room', () => {
    renderAt('/rooms/!a:localhost')

    expect(screen.getByTestId('room-list')).not.toBe(null)
  })

  it('puts the contacts in place of the room list, the room still open', () => {
    renderAt('/rooms/!a:localhost/contacts')

    expect(screen.getByTestId('contacts')).not.toBe(null)
    expect(screen.queryByTestId('room-list')).toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!a:localhost')
  })

  it('puts the activity in place of the room list, the room still open', () => {
    renderAt('/rooms/!a:localhost/activity')

    expect(screen.getByTestId('activity')).not.toBe(null)
    expect(screen.queryByTestId('room-list')).toBe(null)
    expect(screen.getByTestId('chat-pane').dataset.room).toBe('!a:localhost')
  })

  it('shows no room list inside Twake Space (D39)', () => {
    renderAt('/embed/rooms/!a:localhost')

    expect(screen.queryByTestId('room-list')).toBe(null)
    expect(
      screen.queryByRole('navigation', { name: 'regions.conversations' })
    ).toBe(null)
  })

  it('folds the room list by itself during a call', () => {
    mockCallRoomId = '!a:localhost'

    renderAt('/rooms/!a:localhost')

    expect(
      screen
        .getByRole('button', { name: 'Hide the room list' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('keeps the room list the user brought back during a call, and says so to the analytics', () => {
    mockCallRoomId = '!a:localhost'
    const goTo = renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))
    stay(goTo)

    expect(
      screen
        .getByRole('button', { name: 'Hide the room list' })
        .getAttribute('aria-pressed')
    ).toBe('false')
    expect(mockTrackUiAction).toHaveBeenCalledWith({
      name: 'room_list_folded',
      roomId: '!a:localhost',
      isFolded: false,
      input: 'pointer'
    })
  })

  it('brings the room list back when the call ends, whatever the user chose during it', () => {
    mockCallRoomId = '!a:localhost'
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))

    mockCallRoomId = null
    stay(goTo)

    expect(
      screen
        .getByRole('button', { name: 'Hide the room list' })
        .getAttribute('aria-pressed')
    ).toBe('false')
  })

  it('keeps the room list folded by the user outside a call', () => {
    const goTo = renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))
    stay(goTo)

    expect(
      screen
        .getByRole('button', { name: 'Hide the room list' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('keeps the room list the user brought back during a call when they come back to its room in that call', () => {
    mockCallRoomId = '!a:localhost'
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))

    goTo('/rooms/!b:localhost')
    goTo('/rooms/!a:localhost')

    expect(isListFolded()).toBe(false)
  })

  it('folds the room list again when the user is in the call of another room (D591)', () => {
    mockCallRoomId = '!a:localhost'
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))
    stay(goTo)
    expect(isListFolded()).toBe(false)

    mockCallRoomId = '!b:localhost'
    goTo('/rooms/!b:localhost')

    expect(isListFolded()).toBe(true)
  })

  it('folds the room list again for a new call in the same room (D591)', () => {
    mockCallRoomId = '!a:localhost'
    const goTo = renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Hide the room list' }))
    mockCallRoomId = null
    stay(goTo)
    expect(isListFolded()).toBe(false)

    mockCallRoomId = '!a:localhost'
    stay(goTo)

    expect(isListFolded()).toBe(true)
  })

  it('tells the conversation it is away from the room of the frame during a call of another room (D195)', () => {
    mockCallRoomId = '!call:localhost'

    renderAt('/embed/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane').dataset.away).toBe('true')
  })

  it('shows the room of the frame as its own outside a call', () => {
    renderAt('/embed/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane').dataset.away).toBe('false')
  })

  it('drops the profile, thread and message of the address when the room of a call takes the frame (D195)', () => {
    const goTo = renderAt(
      '/embed/rooms/!room:localhost?user=@bob:localhost&thread=$t&event=$e'
    )

    mockCallRoomId = '!call:localhost'
    goTo('/embed/rooms/!room:localhost?user=@bob:localhost&thread=$t&event=$e')
    stay(goTo)

    expect(mockSearch.get('user')).toBe(null)
    expect(mockSearch.get('thread')).toBe(null)
    expect(mockSearch.get('event')).toBe(null)
    expect(
      screen.queryByRole('complementary', { name: 'Profile of @bob:localhost' })
    ).toBe(null)
  })

  it('leaves no stale address for Back when a call takes the frame or gives it back (D195)', () => {
    const goTo = renderAt('/embed/rooms/!room:localhost')
    goTo('/embed/rooms/!room:localhost?user=@bob:localhost')

    mockCallRoomId = '!call:localhost'
    stay(goTo)
    goTo('/embed/rooms/!room:localhost?event=$e')
    mockCallRoomId = null
    stay(goTo)

    // Each cleanup took the place of the address it cleaned: Back never
    // brings back a profile or a message of the room left
    expect(mockHistory).toEqual([
      '/embed/rooms/!room:localhost',
      '/embed/rooms/!room:localhost',
      '/embed/rooms/!room:localhost'
    ])
  })

  it('shows the conversation alone on a phone', () => {
    matchEveryMedia()

    renderAt('/rooms/!a:localhost')

    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('main', { name: 'regions.main' })).not.toBe(null)
  })

  it('shows the profile alone on a phone', () => {
    matchEveryMedia()

    renderAt('/rooms/!a:localhost?user=@bob:localhost')

    expect(screen.getByRole('dialog', { name: 'regions.details' })).not.toBe(
      null
    )
  })

  it('shows the info alone on a phone once opened', () => {
    matchEveryMedia()
    renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))

    expect(screen.getByRole('dialog', { name: 'regions.details' })).not.toBe(
      null
    )
  })

  it('shows the contacts alone on a phone', () => {
    matchEveryMedia()

    renderAt('/rooms/!a:localhost/contacts')

    expect(
      screen.getByRole('main', { name: 'regions.conversations' })
    ).not.toBe(null)
  })

  it('shows Create alone on a phone, even with a profile in the address', () => {
    matchEveryMedia()

    renderAt('/rooms/!a:localhost/new?user=@bob:localhost')

    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Create' })).not.toBe(null)
  })

  it('closes the floating profile with Escape', () => {
    matchEveryMedia()
    const goTo = renderAt('/rooms/!a:localhost?user=@bob:localhost')

    fireEvent.keyDown(document, { key: 'Escape' })
    stay(goTo)

    expect(mockSearch.get('user')).toBe(null)
    expect(screen.queryByRole('dialog', { name: 'regions.details' })).toBe(null)
  })

  it('closes the floating info with Escape', () => {
    matchEveryMedia()
    renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(
      screen.queryByRole('complementary', { name: 'Info of !a:localhost' })
    ).toBe(null)
    expect(screen.queryByRole('main', { name: 'regions.details' })).toBe(null)
  })
})
