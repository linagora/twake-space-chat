/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  type ReactElement,
  type ReactNode
} from 'react'

import { getFeedbackService } from '@/app/errorReporting'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomsScreen } from './RoomsScreen'

// react-router 8 is ES modules only (it reads import.meta), which Jest cannot
// run as CommonJS. This stands in for it: a path is matched against the
// patterns of the <Route> elements, the paths of RoomsScreen being the ones
// under test.
let mockPath = '/'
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
    useSearchParams: () => [new URLSearchParams(), () => undefined],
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
  ChatPane: ({ roomId }: { roomId: string }) => (
    <div data-testid="chat-pane" data-room={roomId} />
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
jest.mock('./InfoPanel', () => ({ InfoPanel: () => null }))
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

function renderAt(path: string): void {
  mockPath = path
  renderWithTheme(<RoomsScreen />)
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
