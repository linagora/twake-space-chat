/** @jest-environment jsdom */
/*
 * Need (D945, D3): in a forum room, `?thread=<post>` opens the post in the
 * side pane, never in a floating thread window; closing the pane removes
 * `?thread=`; another room still opens the thread window; a thread the
 * unread-replies logic would open takes no window slot in a forum room; and
 * another post opened scrolls the pane back to its top.
 */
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
import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import {
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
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
const ROOM = '!room:test'
const POST = '$post1'
const OTHER_POST = '$post2'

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

interface Shown {
  app: ReturnType<typeof createChatApp>
}

/**
 * The room on screen at `address`, with two posts (or two threads, in a room
 * that is no forum): `$post1` « Crash on start » and `$post2` « Dark mode ».
 */
async function renderAt(
  address: string,
  options: { isForum: boolean; unreadThreadId?: string } = { isForum: true }
): Promise<Shown> {
  const [pathname = '', query = ''] = address.split('?')
  mockPath = pathname
  mockSearch = new URLSearchParams(query)
  mockLocationState = null
  const forum = new InMemoryForum(ME, [ROOM])
  await forum.savePost(ROOM, {
    title: 'Crash on start',
    kind: 'bug',
    text: 'Body one'
  })
  await forum.savePost(ROOM, {
    title: 'Dark mode',
    kind: 'idea',
    text: 'Body two'
  })
  const first = aMessage({
    id: POST,
    text: 'Crash on start\n\nBody one',
    senderId: ME,
    senderName: 'Me',
    isOwn: true
  })
  const second = aMessage({
    id: OTHER_POST,
    text: 'Dark mode\n\nBody two',
    senderId: ME,
    senderName: 'Me',
    isOwn: true
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, hasName: true, isForum: options.isForum })],
    infos: [
      {
        roomId: ROOM,
        name: 'Feedback',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [first, second] }
  })
  repository.syncState = 'ready'
  repository.seedThread(POST, [
    first,
    aMessage({ id: '$reply', text: 'Same here', senderName: 'Bob' })
  ])
  repository.seedThread(OTHER_POST, [second])
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, NO_PERMISSIONS)
  roomManagement.members.set(ROOM, [
    member(ME, 'Me'),
    member('@bob:test', 'Bob')
  ])
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    forum
  })
  if (options.unreadThreadId) {
    const threadId = options.unreadThreadId
    app.threads.fetchUnreadThreads = () =>
      Promise.resolve([{ roomId: ROOM, threadId, unreadCount: 1 }])
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (): ReactElement => (
    <QueryClientProvider client={client}>
      <I18nProvider lang="en">
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          {withToasts(<RoomsScreen />)}
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  // The address the screens wrote is read again, as the router does
  mockRerender = () => {
    rerender(themed(tree()))
  }
  await settle()
  return { app }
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

const threadWindows = (): HTMLElement[] =>
  screen.queryAllByRole('dialog', { name: 'chat.thread' })
const postPane = (): HTMLElement | null => screen.queryByTestId('forum-me-too')

/** The boxes of the side pane, from the vote up to the one that also holds the list. */
const paneNodes = (): HTMLElement[] => {
  const list = screen.getByTestId('forum-search')
  const nodes: HTMLElement[] = []
  for (
    let node: HTMLElement | null = screen.getByTestId('forum-me-too');
    node && !node.contains(list);
    node = node.parentElement
  ) {
    nodes.push(node)
  }
  return nodes
}

describe('a post of a forum room', () => {
  it('opens in the side pane, in no thread window', async () => {
    await renderAt(`/rooms/${ROOM}?thread=${POST}`)

    expect(await screen.findByTestId('forum-me-too')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Crash on start' })).toBeTruthy()
    expect(threadWindows()).toHaveLength(0)
    // The list stays in the centre, with the post marked open
    expect(screen.getByTestId('forum-search')).toBeTruthy()
  })

  it('closing the pane takes ?thread= off the address', async () => {
    await renderAt(`/rooms/${ROOM}?thread=${POST}`)
    fireEvent.click(await screen.findByTestId('forum-post-close'))
    await settle()

    expect(mockSearch.get('thread')).toBeNull()
    expect(postPane()).toBeNull()
    expect(screen.getByTestId('forum-search')).toBeTruthy()
  })

  it('a click on a post of the list opens it in the pane', async () => {
    await renderAt(`/rooms/${ROOM}`)
    expect(postPane()).toBeNull()

    fireEvent.click(await screen.findByText('Dark mode'))
    await settle()

    expect(mockSearch.get('thread')).toBe(OTHER_POST)
    expect(screen.getByTestId('forum-me-too')).toBeTruthy()
    expect(threadWindows()).toHaveLength(0)
  })

  it('another post opened brings the pane back to its top, on its title', async () => {
    await renderAt(`/rooms/${ROOM}?thread=${POST}`)
    await screen.findByTestId('forum-me-too')
    // The reader had scrolled down the first post
    for (const node of paneNodes()) node.scrollTop = 120

    mockSearch = new URLSearchParams({ thread: OTHER_POST })
    await settle()

    expect(
      await screen.findByRole('heading', { name: 'Dark mode' })
    ).toBeTruthy()
    for (const node of paneNodes()) expect(node.scrollTop).toBe(0)
    expect(
      document.activeElement?.closest('[data-testid="pane-header"]')
    ).not.toBeNull()
  })

  it('a thread the unread replies would open takes no window in a forum room', async () => {
    await renderAt(`/rooms/${ROOM}`, { isForum: true, unreadThreadId: POST })
    await settle()

    expect(threadWindows()).toHaveLength(0)
  })
})

describe('a thread of a room that is not a forum', () => {
  it('still opens in its window', async () => {
    await renderAt(`/rooms/${ROOM}?thread=${POST}`, { isForum: false })

    await waitFor(() => {
      expect(threadWindows()).toHaveLength(1)
    })
    expect(postPane()).toBeNull()
  })

  it('the unread replies still open it, folded, in its window', async () => {
    await renderAt(`/rooms/${ROOM}`, {
      isForum: false,
      unreadThreadId: POST
    })
    await settle()

    await waitFor(() => {
      expect(threadWindows()).toHaveLength(1)
    })
  })
})
