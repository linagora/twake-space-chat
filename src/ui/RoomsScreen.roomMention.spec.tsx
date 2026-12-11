/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { RoomsScreen } from './RoomsScreen'

// react-router 8 is ES modules only (it reads import.meta), which Jest cannot
// run as CommonJS. This stands in for it: a path is matched against the
// patterns of the <Route> elements, the paths of RoomsScreen being the ones
// under test.
const mockNavigate = jest.fn()
let mockPath = '/'
// The query of the address; `setSearchParams` writes it back, as the router
let mockSearch = new URLSearchParams()
// The entries of the browser history, the last one on screen: Back goes to
// the one before it
let mockHistory: string[] = []
// The screens reading the address, told when it changes
const mockListeners = new Set<() => void>()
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
  // The router renders the screens that read the address again
  mockListeners.forEach(listener => {
    listener()
  })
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
    useSearchParams: () => {
      const [, setTick] = useState(0)
      useEffect(() => {
        const listener = (): void => {
          setTick(tick => tick + 1)
        }
        mockListeners.add(listener)
        return () => {
          mockListeners.delete(listener)
        }
      }, [])
      return [mockSearch, mockSetSearchParams]
    },
    useMatch: (pattern: string) => {
      const params = mockMatch(pattern)
      return params ? { params } : null
    },
    useNavigate: () => mockNavigate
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
  TwakeBar: () => null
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
jest.mock('@/ds/AppBar/AppBar', () => ({ AppBar: () => null }))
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
// No call in this spec
jest.mock('./calls/useCall', () => ({
  useIsInCall: () => false,
  useCallRoomId: () => null,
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
    onOpenProfile: (userId: string, source: 'author' | 'mention') => void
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
          onOpenProfile('@room', 'mention')
        }}
      >
        @room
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
    onOpenProfile
  }: {
    roomId: string
    threadId: string
    onOpenProfile: (userId: string, source: 'mention') => void
  }) => (
    <section
      aria-label={`Thread ${threadId} of ${roomId}`}
      data-testid="thread"
    >
      <button
        type="button"
        onClick={() => {
          onOpenProfile('@room', 'mention')
        }}
      >
        @room in the thread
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

const info = (room: string): HTMLElement | null =>
  screen.queryByRole('complementary', { name: `Info of ${room}` })

beforeEach(() => {
  jest.clearAllMocks()
  mockInfoAskedFor.length = 0
})

// Need of 2026-12-02: « @room » is clickable as the other mentions; it opens
// the info of the room beside the conversation, never the profile of a person
describe('RoomsScreen, a click on « @room » (D823)', () => {
  it('opens the info of the room beside the conversation', () => {
    renderAt('/rooms/!a:localhost')
    expect(info('!a:localhost')).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(info('!a:localhost')).not.toBe(null)
    expect(screen.queryByRole('complementary', { name: /Profile of/ })).toBe(
      null
    )
  })

  it('tells the analytics the info opened, not a profile', () => {
    renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(mockTrackUiAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'info_panel_toggled',
        roomId: '!a:localhost',
        isOpen: true
      })
    )
    expect(mockTrackProfileOpened).not.toHaveBeenCalled()
  })

  it('leaves the address without a user, and without the ask once taken', () => {
    renderAt('/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(mockSearch.get('user')).toBe(null)
    expect(mockSearch.get('info')).toBe(null)
  })

  it('never closes an info already open', () => {
    renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))
    expect(info('!a:localhost')).not.toBe(null)

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(info('!a:localhost')).not.toBe(null)
  })

  it('opens the info again once it was opened then closed', () => {
    renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Room info' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close the info' }))
    expect(info('!a:localhost')).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(info('!a:localhost')).not.toBe(null)
  })

  it('never changes the view of an info open on its search', () => {
    renderAt('/rooms/!a:localhost')
    fireEvent.click(screen.getByRole('button', { name: 'Search in the room' }))
    expect(screen.getByRole('searchbox', { name: 'Search' })).not.toBe(null)

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(screen.getByRole('searchbox', { name: 'Search' })).not.toBe(null)
  })

  it('opens the info of the room too inside /embed/', () => {
    renderAt('/embed/rooms/!a:localhost')

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(info('!a:localhost')).not.toBe(null)
    expect(mockTrackProfileOpened).not.toHaveBeenCalled()
  })

  it('opens the info from the address `?info=1`, as `?search=1`', () => {
    renderAt('/rooms/!a:localhost?info=1')

    expect(info('!a:localhost')).not.toBe(null)
    expect(mockSearch.get('info')).toBe(null)
  })

  it('from a thread window, goes to the room of the thread with its info', () => {
    renderAt('/rooms/!b:localhost?thread=$root')

    fireEvent.click(screen.getByRole('button', { name: '@room in the thread' }))

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    const [to] = mockNavigate.mock.calls[0] as [string]
    expect(to).toMatch(/^\/rooms\/![^/?]*b[^/?]*\?/)
    expect(to).toContain('info=1')
    expect(to).not.toContain('user=')
    expect(mockTrackProfileOpened).not.toHaveBeenCalled()
  })

  it('from a thread window inside /embed/, stays in the frame', () => {
    renderAt('/embed/rooms/!b:localhost?thread=$root')

    fireEvent.click(screen.getByRole('button', { name: '@room in the thread' }))

    const [to] = mockNavigate.mock.calls[0] as [string]
    expect(to).toMatch(/^\/embed\/rooms\//)
    expect(to).toContain('info=1')
  })
})
