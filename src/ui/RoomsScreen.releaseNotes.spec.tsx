/** @jest-environment jsdom */
// Need of 2026-11-25 (Clément): after « Reload » of the new version dialog,
// the user lands on the Release notes room of their deployment
// (RELEASE_NOTES_ROOM, an id or an alias), previewed with Join when they are
// not in it (D581). Without that room, or inside Twake Space (/embed/), the
// page just reloads, as before.
import { fireEvent, screen } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  type ReactElement,
  type ReactNode
} from 'react'

import { assignPage } from '@/app/navigatePage'
import { reloadPage } from '@/app/reloadPage'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomsScreen } from './RoomsScreen'

// react-router 8 is ES modules only: this stands in for it (as in
// RoomsScreen.spec.tsx), the address being the one of each test
let mockPath = '/'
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
    useLocation: () => ({ pathname: mockPath, search: '' }),
    useSearchParams: () => [new URLSearchParams(), () => undefined],
    useMatch: (pattern: string) => {
      const params = mockMatch(pattern)
      return params ? { params } : null
    },
    useNavigate: () => () => undefined
  }
})

// The dialog of the package, as the user sees it once a new build is served:
// its « Reload » runs the reload it was given, else reloads the page itself
const mockPackageReload = jest.fn()
jest.mock('@linagora/twake-react-new-version', () => ({
  NewVersionDialog: ({ reload }: { reload?: () => void }) => (
    <div role="dialog" aria-label="New version available">
      <button type="button" onClick={reload ?? mockPackageReload}>
        Reload
      </button>
    </div>
  )
}))
// The page leaves or reloads through these seams: jsdom navigates nowhere
jest.mock('@/app/navigatePage', () => ({
  assignPage: jest.fn(),
  replacePage: jest.fn()
}))
jest.mock('@/app/reloadPage', () => ({ reloadPage: jest.fn() }))

// The Release notes room of the deployment, null: none
let mockReleaseNotesRoom: string | null = null
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: () => undefined },
      contacts: {},
      settings: {},
      profile: { trackProfileOpened: () => undefined },
      threads: { trackThreadOpened: () => undefined },
      notifications: {
        saveCallRingRule: () => Promise.resolve(),
        saveAssistantRequestRule: () => Promise.resolve()
      }
    },
    accountKey: 'account',
    userId: '@alice:localhost',
    platform: null,
    releaseNotesRoom: mockReleaseNotesRoom
  })
}))

// The rest of the screen is not what is tested
jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: () => ({}),
  FeedbackBarButton: () => null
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
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: jest.fn(), state: { status: 'loading' } })
}))
jest.mock('@/ds/AppBar/AppBar', () => ({ AppBar: () => null }))
jest.mock('@/ds/BottomNav/BottomNav', () => ({ BottomNav: () => null }))
jest.mock('@/ds/IconAction/IconAction', () => ({ IconAction: () => null }))
jest.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({
    getQueryData: () => undefined,
    invalidateQueries: () => Promise.resolve()
  }),
  useQueries: () => [],
  useMutation: () => ({ reset: () => undefined, mutate: () => undefined })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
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
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
}))
jest.mock('./calls/CallFailedNotice', () => ({ CallFailedNotice: () => null }))
jest.mock('./calls/useCall', () => ({
  useIsInCall: () => false,
  useCallRoomId: () => null,
  useFrameState: () => 'none'
}))
jest.mock('./AssistantQuestionHost', () => ({
  AssistantQuestionHost: () => null
}))
jest.mock('./ChatPane', () => ({ ChatPane: () => null }))
jest.mock('./ContactsScreen', () => ({
  ContactsScreen: () => null,
  ContactsList: () => null
}))
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  prefetchPanels: () => () => undefined,
  CreatePage: () => null,
  CreateRoomView: () => null,
  CreateRoomScreen: () => null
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
jest.mock('./MailCompose', () => ({
  ...jest.requireActual<object>('./MailCompose'),
  MailComposeHost: () => null
}))
jest.mock('./ProfilePanel', () => ({ ProfilePanel: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./QuickSwitcher', () => ({ QuickSwitcher: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('./SettingsScreen', () => ({ SettingsScreen: () => null }))
jest.mock('./ThreadPanel', () => ({ ThreadPanel: () => null }))

beforeEach(() => {
  performance.mark = () => ({}) as PerformanceMark
  performance.clearMarks = () => undefined
  jest.mocked(assignPage).mockClear()
  jest.mocked(reloadPage).mockClear()
  mockPackageReload.mockClear()
  mockReleaseNotesRoom = null
})

/** The rooms screen at `path`, where the user presses « Reload ». */
function reloadAt(path: string): void {
  mockPath = path
  renderWithTheme(<RoomsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
}

/** Where the page went, as an address of the app (origin of jsdom). */
function wentTo(): URL[] {
  return jest
    .mocked(assignPage)
    .mock.calls.map(([url]) => new URL(url, window.location.origin))
}

/** How many times the page reloaded in place, by the app or the package. */
const reloadsInPlace = (): number =>
  jest.mocked(reloadPage).mock.calls.length +
  mockPackageReload.mock.calls.length

describe('« Reload » of the new version dialog', () => {
  it('lands on the Release notes room of the deployment, by its id', () => {
    mockReleaseNotesRoom = '!notes:twake.app'

    reloadAt('/rooms/!room:localhost')

    const [target, ...more] = wentTo()
    expect(more).toEqual([])
    expect(target?.origin).toBe(window.location.origin)
    expect(target?.pathname).toBe('/rooms/!notes%3Atwake.app')
    // Joined through its server when the user is not in it (D581)
    expect(target?.searchParams.getAll('via')).toEqual(['twake.app'])
    expect(reloadsInPlace()).toBe(0)
  })

  it('lands on the Release notes room of the deployment, by its alias', () => {
    mockReleaseNotesRoom = '#release-notes:twake.app'

    reloadAt('/rooms/!room:localhost')

    const [target, ...more] = wentTo()
    expect(more).toEqual([])
    expect(target?.pathname).toBe('/rooms/%23release-notes%3Atwake.app')
    expect(target?.searchParams.getAll('via')).toEqual(['twake.app'])
    expect(reloadsInPlace()).toBe(0)
  })

  it('lands on the room from any screen, the list or the settings too', () => {
    mockReleaseNotesRoom = '!notes:twake.app'

    reloadAt('/')

    expect(wentTo().map(url => url.pathname)).toEqual([
      '/rooms/!notes%3Atwake.app'
    ])
  })

  it('just reloads the page when the deployment names no such room', () => {
    reloadAt('/rooms/!room:localhost')

    expect(wentTo()).toEqual([])
    expect(reloadsInPlace()).toBe(1)
  })

  it('just reloads the page inside Twake Space, which keeps its one room', () => {
    mockReleaseNotesRoom = '!notes:twake.app'

    reloadAt('/embed/rooms/!room:localhost')

    expect(wentTo()).toEqual([])
    expect(reloadsInPlace()).toBe(1)
  })
})
