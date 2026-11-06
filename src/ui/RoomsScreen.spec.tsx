/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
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
function mockSetSearchParams(
  update: URLSearchParams | ((params: URLSearchParams) => URLSearchParams)
): void {
  mockSearch =
    typeof update === 'function'
      ? update(new URLSearchParams(mockSearch))
      : update
}
function mockMatch(pattern: string): Record<string, string> | null {
  const names: string[] = []
  const source = pattern
    .replace(/\/\*$/, '(?:/.*)?')
    .replace(/:(\w+)/g, (_, name: string) => {
      names.push(name)
      return '([^/]+)'
    })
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
  FeedbackButton: () => <button data-testid="twake-feedback-button" />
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
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      contacts: {},
      settings: {},
      profile: {},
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
  useQueries: () => [],
  useMutation: () => ({ reset: () => undefined, mutate: () => undefined })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
// A first-run dialog, modal: it would hide the screen under test
jest.mock('./PersonalizeDialog', () => ({ PersonalizeDialog: () => null }))
jest.mock('./StatusDialog', () => ({ StatusDialog: () => null }))
jest.mock('./ActivityScreen', () => ({ ActivityScreen: () => null }))
jest.mock('./AnalyticsConsentBar', () => ({
  AnalyticsConsentBar: () => null,
  PageViews: () => null
}))
jest.mock('./calls/EmbedCall', () => ({ EmbedCall: () => null }))
jest.mock('./calls/IncomingCallBanner', () => ({
  IncomingCallBanner: () => null
}))
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
}))
let mockCallRoomId: string | null = null
jest.mock('./calls/useCall', () => ({
  useIsInCall: () => false,
  useCallRoomId: () => mockCallRoomId
}))
jest.mock('./AssistantQuestionHost', () => ({
  AssistantQuestionHost: () => null
}))
jest.mock('./ChatPane', () => ({
  ChatPane: ({
    roomId,
    onToggleInfo
  }: {
    roomId: string
    onToggleInfo: () => void
  }) => (
    <div data-testid="chat-pane" data-room={roomId}>
      <button type="button" onClick={onToggleInfo}>
        Room info
      </button>
    </div>
  )
}))
jest.mock('./ContactsScreen', () => ({ ContactsScreen: () => null }))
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
    startsSearching
  }: {
    roomId: string
    startsSearching: boolean
  }) => {
    useEffect(() => {
      mockInfoAskedFor.push(roomId)
    }, [roomId])
    return (
      <aside aria-label={`Info of ${roomId}`}>
        {startsSearching ? <input type="search" aria-label="Search" /> : null}
      </aside>
    )
  }
}))
jest.mock('./NotificationsWatcher', () => ({
  NotificationsWatcher: () => null
}))
jest.mock('./ProfilePanel', () => ({ ProfilePanel: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./QuickSwitcher', () => ({
  QuickSwitcher: () => <div data-testid="quick-switcher" />
}))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('./SettingsScreen', () => ({ SettingsScreen: () => null }))
jest.mock('./ThreadPanel', () => ({ ThreadPanel: () => null }))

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
  }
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

describe('RoomsScreen feedback button', () => {
  beforeEach(() => {
    jest.mocked(getFeedbackService).mockReturnValue({
      attach: jest.fn(() => jest.fn()),
      setColorScheme: jest.fn()
    })
  })

  it('is in the standalone room, in the shell of Chat', () => {
    renderAt('/rooms/!room:localhost')

    expect(screen.getByTestId('chat-pane')).not.toBe(null)
    expect(screen.getByTestId('twake-feedback-button')).not.toBe(null)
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

describe('RoomsScreen and the ring of calls', () => {
  it('writes the push rule of the ring inside Twake Space too (D106)', () => {
    mockSaveCallRingRule.mockClear()

    renderAt('/embed/rooms/!room:localhost')

    expect(mockSaveCallRingRule).toHaveBeenCalled()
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
})
