/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { RoomsScreen } from './RoomsScreen'
import { useReadOnScreen } from './useReadOnScreen'

let mockPath = '/'
let mockSearch = new URLSearchParams()
let mockHistory: string[] = []
function mockAddress(): string {
  const query = mockSearch.toString()
  return query ? `${mockPath}?${query}` : mockPath
}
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

jest.mock('@linagora/twake-react-new-version', () => ({
  NewVersionDialog: () => null
}))
jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: () => ({}),
  FeedbackBarButton: () => <button data-testid="twake-feedback-button" />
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
const mockTrackUiAction = jest.fn()
const mockTrackProfileOpened = jest.fn()
const mockTrackThreadOpened = jest.fn()
const mockFetchUnreadThreads = jest.fn()
const mockFetchThreadMessages = jest.fn<Promise<Message[]>, []>()
const mockReadOnScreen = jest.fn()
const mockRefetchers = new Set<() => void>()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: mockTrackUiAction },
      contacts: {},
      rooms: { readOnScreen: mockReadOnScreen },
      settings: {},
      profile: { trackProfileOpened: mockTrackProfileOpened },
      threads: {
        trackThreadOpened: mockTrackThreadOpened,
        fetchUnreadThreads: mockFetchUnreadThreads,
        fetchThreadResolution: () =>
          Promise.resolve({ isResolved: false, canChange: false }),
        fetchThreadFollow: () =>
          Promise.resolve({ isFollowing: true, isMuted: false }),
        fetchThreadMessages: () => mockFetchThreadMessages()
      },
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
jest.mock('@/ds/AppBar/AppBar', () => ({ AppBar: () => null }))
jest.mock('@/ds/BottomNav/BottomNav', () => ({ BottomNav: () => null }))
jest.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: ({ queryFn }: { queryFn?: () => unknown }) => {
    const [data, setData] = useState<unknown>(undefined)
    useEffect(() => {
      const run = (): void => {
        void Promise.resolve()
          .then(() => queryFn?.())
          .then(setData, () => undefined)
      }
      run()
      mockRefetchers.add(run)
      return () => {
        mockRefetchers.delete(run)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return { data }
  },
  useQueryClient: () => ({
    getQueryData: () => undefined,
    setQueryData: () => undefined,
    invalidateQueries: () => Promise.resolve()
  }),
  useQueries: () => [],
  useMutation: () => ({ reset: () => undefined, mutate: () => undefined })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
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
jest.mock('./calls/FloatingCall', () => ({ FloatingCall: () => null }))
jest.mock('./calls/IncomingCallBanner', () => ({
  IncomingCallBanner: () => null
}))
jest.mock('./calls/CallFailedNotice', () => ({ CallFailedNotice: () => null }))
jest.mock('./calls/CallDeclinedNotice', () => ({
  CallDeclinedNotice: () => null
}))
jest.mock('./calls/PipCall', () => ({
  PipCall: () => <i data-testid="pip-call" />
}))
jest.mock('./calls/useCall', () => ({
  useIsInCall: () => false,
  useCallRoomId: () => null,
  useFrameState: () => 'none'
}))
jest.mock('./AssistantQuestionHost', () => ({
  AssistantQuestionHost: () => null
}))
jest.mock('./ChatPane', () => ({
  ChatPane: ({
    roomId,
    isAwayFromFrame,
    focusEventId,
    isListFolded,
    mentionInsertion,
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
    mentionInsertion: {
      suggestion: { id: string; label: string; detail: string }
    } | null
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
      {mentionInsertion ? (
        <p data-testid="composer-mention">
          {`${mentionInsertion.suggestion.id} ${mentionInsertion.suggestion.label} ${mentionInsertion.suggestion.detail}`}
        </p>
      ) : null}
    </div>
  )
}))
jest.mock('./ContactsScreen', () => ({
  ContactsScreen: () => null,
  ContactsList: () => <div data-testid="contacts" />
}))
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  prefetchPanels: () => () => undefined,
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
jest.mock('./ProfilePanel', () => ({
  ProfilePanel: ({
    userId,
    onClose,
    onMention
  }: {
    userId: string
    onClose: () => void
    onMention: (person: { userId: string; name: string }) => void
  }) => (
    <aside aria-label={`Profile of ${userId}`}>
      <button type="button" onClick={onClose}>
        Close the profile
      </button>
      <button
        type="button"
        onClick={() => {
          onMention({ userId, name: 'Bob' })
        }}
      >
        Mention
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
jest.mock('./ThreadConversation', () => ({
  ThreadConversation: ({
    roomId,
    threadId
  }: {
    roomId: string
    threadId: string
  }) => {
    const scroller = useRef<HTMLDivElement>(null)
    const [messages, setMessages] = useState<Message[] | undefined>(undefined)
    useEffect(() => {
      void Promise.resolve(mockFetchThreadMessages()).then(setMessages)
    }, [])
    useReadOnScreen({
      roomId,
      threadId,
      unread: 1,
      messages,
      scroller,
      read: mockReadOnScreen
    })
    return (
      <div ref={scroller}>
        <p>{`thread ${threadId}`}</p>
        {messages?.map(message => (
          <div key={message.id} id={`message-${message.id}`} />
        ))}
      </div>
    )
  }
}))
jest.mock('./PinnedBar', () => ({ PinnedBar: () => null }))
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
  return next => {
    go(next)
    rerender(themed(<RoomsScreen />))
  }
}

beforeEach(() => {
  performance.mark = () => ({}) as PerformanceMark
  performance.clearMarks = () => undefined
})

const unread = (
  roomId: string,
  threadId: string,
  unreadCount = 1
): { roomId: string; threadId: string; unreadCount: number } => ({
  roomId,
  threadId,
  unreadCount
})

const windows = (): HTMLElement[] =>
  screen.queryAllByRole('dialog', { name: 'chat.thread' })

beforeEach(() => {
  mockFetchUnreadThreads.mockReset()
  mockFetchUnreadThreads.mockResolvedValue([])
  mockFetchThreadMessages.mockReset()
  mockFetchThreadMessages.mockResolvedValue([])
  mockReadOnScreen.mockReset()
  mockReadOnScreen.mockResolvedValue({ ok: true })
})

const refetch = (): Promise<void> =>
  act(async () => {
    mockRefetchers.forEach(run => {
      run()
    })
    await new Promise(resolve => setTimeout(resolve, 0))
  })

const windowOf = (threadId: string): HTMLElement | undefined =>
  windows().find(
    each => within(each).queryByText(`thread ${threadId}`) !== null
  )
const need = (threadId: string): HTMLElement => {
  const found = windowOf(threadId)
  if (!found) throw new Error(`no window for ${threadId}`)
  return found
}
const press = (threadId: string, name: string): void => {
  fireEvent.click(within(need(threadId)).getByRole('button', { name }))
}

describe('RoomsScreen and the replies of a thread the user takes part in', () => {
  it('shows the window of the thread folded, with its unread count, in another room', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread('!one:localhost', '$t1')])

    renderAt('/rooms/!two:localhost')

    const [threadWindow] = await screen.findAllByRole('dialog', {
      name: 'chat.thread'
    })
    if (!threadWindow) throw new Error('no thread window')
    expect(threadWindow.dataset.minimized).toBe('true')
    expect(within(threadWindow).getByText('1')).not.toBe(null)
    expect(windows()).toHaveLength(1)
  })

  it('counts the unread replies of each thread on its own window', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread('!one:localhost', '$t1', 7)
    ])

    renderAt('/rooms/!two:localhost')

    const [threadWindow] = await screen.findAllByRole('dialog', {
      name: 'chat.thread'
    })
    if (!threadWindow) throw new Error('no thread window')
    expect(within(threadWindow).getByText('7')).not.toBe(null)
  })

  it('shows it on a screen that is no room at all', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread('!one:localhost', '$t1')])

    renderAt('/contacts')

    const [threadWindow] = await screen.findAllByRole('dialog', {
      name: 'chat.thread'
    })
    if (!threadWindow) throw new Error('no thread window')
    expect(threadWindow.dataset.minimized).toBe('true')
  })

  it('unfolds the window when the user clicks it', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread('!one:localhost', '$t1')])
    renderAt('/rooms/!two:localhost')
    const [threadWindow] = await screen.findAllByRole('dialog', {
      name: 'chat.thread'
    })
    if (!threadWindow) throw new Error('no thread window')

    fireEvent.click(
      within(threadWindow).getByRole('button', {
        name: 'chat.restoreThread'
      })
    )

    expect(windows()[0]?.dataset.minimized).toBe('false')
  })

  it('shows no window when no thread of the user has an unread reply', async () => {
    renderAt('/rooms/!two:localhost')

    await act(() => Promise.resolve())
    expect(mockFetchUnreadThreads).toHaveBeenCalled()
    expect(windows()).toHaveLength(0)
  })

  it('opens no second window for a thread whose window is already open, and leaves it as it is', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread('!one:localhost', '$t1')])

    renderAt('/rooms/!one:localhost?thread=$t1')

    await act(() => Promise.resolve())
    expect(windows()).toHaveLength(1)
    expect(windows()[0]?.dataset.minimized).toBe('false')
  })

  it('keeps to three windows at once (D309)', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread('!one:localhost', '$t1'),
      unread('!one:localhost', '$t2'),
      unread('!two:localhost', '$t3'),
      unread('!three:localhost', '$t4')
    ])

    renderAt('/rooms/!four:localhost')

    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    expect(windows()).toHaveLength(3)
  })
})

const ONE = '!one:localhost'
const TWO = '!two:localhost'

describe('RoomsScreen: automatic windows and the user’s own', () => {
  it('never closes a window opened by hand to make room for an automatic one', async () => {
    renderAt(`/rooms/${ONE}?thread=$manual`)
    await act(() => Promise.resolve())
    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3')
    ])
    await refetch()
    expect(windows()).toHaveLength(3)

    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4')
    ])
    await refetch()

    expect(windowOf('$manual')?.dataset.minimized).toBe('false')
    expect(windows()).toHaveLength(3)
  })

  it('keeps an automatic window the user unfolded when another one comes', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4')
    ])
    renderAt(`/rooms/${ONE}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    expect(windows()).toHaveLength(3)
    press('$t4', 'chat.restoreThread')

    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4'),
      unread(TWO, '$t5')
    ])
    await refetch()

    expect(windowOf('$t4')?.dataset.minimized).toBe('false')
    expect(windows()).toHaveLength(3)
  })
})

describe('RoomsScreen: the ceiling of three windows (D309, D690)', () => {
  it('shows exactly the three windows of the user and none for a fourth thread', async () => {
    const go = renderAt(`/rooms/${ONE}?thread=$m1`)
    go(`/rooms/${ONE}?thread=$m2`)
    go(`/rooms/${ONE}?thread=$m3`)
    await act(() => Promise.resolve())

    mockFetchUnreadThreads.mockResolvedValue([unread(TWO, '$t4')])
    await refetch()

    expect(windows()).toHaveLength(3)
    expect(windowOf('$t4')).toBeUndefined()
  })

  it('leaves another folded window folded when a different window is opened', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread(ONE, '$t1'),
      unread(TWO, '$t2')
    ])
    const go = renderAt('/rooms/!three:localhost')
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    await waitFor(() => {
      expect(windows()).toHaveLength(2)
    })

    go(`/rooms/${ONE}?thread=$t1`)
    await act(() => Promise.resolve())

    expect(need('$t1').dataset.minimized).toBe('false')
    expect(need('$t2').dataset.minimized).toBe('true')
  })

  it('does not close a window unfolded by its address (?thread=) for a fourth thread', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t1'),
      unread(TWO, '$t2'),
      unread(TWO, '$t3')
    ])
    const go = renderAt(`/rooms/${ONE}`)
    await waitFor(() => {
      expect(windows()).toHaveLength(3)
    })
    go(`/rooms/${TWO}?thread=$t3`)
    await act(() => Promise.resolve())
    expect(need('$t3').dataset.minimized).toBe('false')

    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t1'),
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4')
    ])
    await refetch()

    expect(windows()).toHaveLength(3)
    expect(need('$t3').dataset.minimized).toBe('false')
    expect(windowOf('$t4')).toBeDefined()
    expect(['$t1', '$t2'].filter(id => windowOf(id))).toHaveLength(1)
  })

  it('makes room for a fourth by closing another untouched window, never the unfolded oldest', async () => {
    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4')
    ])
    renderAt(`/rooms/${ONE}`)
    await waitFor(() => {
      expect(windows()).toHaveLength(3)
    })
    press('$t4', 'chat.restoreThread')

    mockFetchUnreadThreads.mockResolvedValue([
      unread(TWO, '$t2'),
      unread(TWO, '$t3'),
      unread(TWO, '$t4'),
      unread(TWO, '$t5')
    ])
    await refetch()
    expect(windows()).toHaveLength(3)
    expect(windowOf('$t4')?.dataset.minimized).toBe('false')
    expect(windowOf('$t5')?.dataset.minimized).toBe('true')
    expect(['$t2', '$t3'].filter(id => windowOf(id))).toHaveLength(1)
  })
})

describe('RoomsScreen: a window the user closed', () => {
  it('does not come back while its count has not grown, whatever another thread does', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1')])
    renderAt(`/rooms/${TWO}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    press('$t1', 'common.close')
    expect(windowOf('$t1')).toBeUndefined()

    mockFetchUnreadThreads.mockResolvedValue([
      unread(ONE, '$t1'),
      unread(TWO, '$t2')
    ])
    await refetch()
    expect(windowOf('$t2')).toBeDefined()
    expect(windowOf('$t1')).toBeUndefined()

    await refetch()
    expect(windowOf('$t1')).toBeUndefined()
  })

  it('comes back folded, with the new count, when a new reply arrives', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1')])
    renderAt(`/rooms/${TWO}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    press('$t1', 'common.close')

    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1', 2)])
    await refetch()

    const back = need('$t1')
    expect(back.dataset.minimized).toBe('true')
    expect(within(back).getByText('2')).not.toBe(null)
  })
})

describe('RoomsScreen: opening a thread that is folded', () => {
  it('unfolds the window when its address is opened (?thread=)', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1')])
    const go = renderAt(`/rooms/${TWO}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    expect(need('$t1').dataset.minimized).toBe('true')

    go(`/rooms/${ONE}?thread=$t1`)

    await act(() => Promise.resolve())
    expect(windows()).toHaveLength(1)
    expect(need('$t1').dataset.minimized).toBe('false')
  })

  it('unfolds the window when the user opens its thread from the conversation', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$root')])
    renderAt(`/rooms/${ONE}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    expect(need('$root').dataset.minimized).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Open the thread' }))

    await act(() => Promise.resolve())
    expect(windows()).toHaveLength(1)
    expect(need('$root').dataset.minimized).toBe('false')
  })
})

describe('RoomsScreen: a window the user unfolded', () => {
  it('stays unfolded after the middle column and back', async () => {
    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1')])
    renderAt(`/rooms/${ONE}`)
    await screen.findAllByRole('dialog', { name: 'chat.thread' })
    press('$t1', 'chat.restoreThread')
    press('$t1', 'chat.expandThread')
    expect(windows()).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'chat.shrinkThread' }))

    expect(need('$t1').dataset.minimized).toBe('false')
  })
})

describe('RoomsScreen: a reply in a thread of another room', () => {
  const sizes = Object.getOwnPropertyDescriptor(
    Element.prototype,
    'clientHeight'
  )
  beforeEach(() => {
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest('[data-minimized="true"]') ? 0 : 400
      }
    })
    document.elementFromPoint = () => null
    mockFetchThreadMessages.mockResolvedValue([aMessage({ id: '$reply' })])
  })
  afterEach(() => {
    jest.restoreAllMocks()
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
    if (sizes) Object.defineProperty(Element.prototype, 'clientHeight', sizes)
    delete (document as { elementFromPoint?: unknown }).elementFromPoint
  })

  it('shows a folded window with « 1 », sends no receipt while folded, and loses the badge once unfolded and read', async () => {
    renderAt(`/rooms/${TWO}`)
    await act(() => Promise.resolve())

    mockFetchUnreadThreads.mockResolvedValue([unread(ONE, '$t1')])
    await refetch()
    const folded = need('$t1')
    expect(folded.dataset.minimized).toBe('true')
    expect(within(folded).getByText('1')).not.toBe(null)

    fireEvent.pointerDown(document.body)
    await act(() => new Promise(resolve => setTimeout(resolve, 500)))
    expect(mockReadOnScreen).not.toHaveBeenCalled()

    fireEvent.pointerDown(document.body)
    press('$t1', 'chat.restoreThread')
    await waitFor(() => {
      expect(mockReadOnScreen).toHaveBeenCalledWith(
        ONE,
        expect.objectContaining({ threadId: '$t1' })
      )
    })

    mockFetchUnreadThreads.mockResolvedValue([])
    await refetch()
    expect(within(need('$t1')).queryByText('1')).toBe(null)
  })
})
