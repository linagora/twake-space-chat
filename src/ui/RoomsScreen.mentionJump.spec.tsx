/** @jest-environment jsdom */
// « When someone tags me, I need to scroll all messages to find the
// message » (as Telegram does): in a room with unread mentions, a round « @ »
// button with their number jumps to the oldest one, then the next, in the
// conversation or in the window of its thread, and goes once none is left.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import {
  Children,
  createContext,
  createElement,
  useContext,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { type NotificationLevel } from '@/domain/notifications'
import {
  NO_FLAGS,
  type RoomReadState,
  type TimelineReadState
} from '@/domain/readState'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { refreshChanges } from './queries'

// react-router 8 is ES modules only (it reads import.meta), which Jest cannot
// run as CommonJS. This stands in for it: a path is matched against the
// patterns of the <Route> elements, the paths of RoomsScreen being the ones
// under test.
let mockPath = '/'
let mockSearch = new URLSearchParams()
let mockLocationState: unknown = null
let mockLocationKey = 0
// As the router: a push is a new key, a replace keeps it; the screen renders
// again at each
let mockNavigationType = 'POP'
let mockVersion = 0
const mockRouterListeners = new Set<() => void>()
function mockRouted(replace = false): void {
  mockNavigationType = replace ? 'REPLACE' : 'PUSH'
  if (!replace) mockLocationKey += 1
  mockVersion += 1
  mockRouterListeners.forEach(listener => {
    listener()
  })
}
function mockNavigate(
  to: string | number | { pathname?: string; search?: string },
  options?: { state?: unknown; replace?: boolean }
): void {
  if (typeof to === 'number') return
  const [pathname = '', query = ''] =
    typeof to === 'string'
      ? to.split('?')
      : [to.pathname ?? mockPath, (to.search ?? '').replace(/^\?/, '')]
  mockPath = pathname || mockPath
  mockSearch = new URLSearchParams(query)
  mockLocationState = options?.state ?? null
  mockRouted(options?.replace)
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
  mockRouted(options?.replace)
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
  return Object.fromEntries(
    names.map((name, i) => [name, decodeURIComponent(found[i + 1] ?? '')])
  )
}
jest.mock('react-router', () => {
  const Params = createContext<Record<string, string>>({})
  const useRouter = (): number =>
    useSyncExternalStore(
      listener => {
        mockRouterListeners.add(listener)
        return () => {
          mockRouterListeners.delete(listener)
        }
      },
      () => mockVersion
    )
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
    useLocation: () => {
      useRouter()
      return {
        pathname: mockPath,
        search: mockSearch.toString(),
        state: mockLocationState,
        key: String(mockLocationKey)
      }
    },
    useSearchParams: () => {
      useRouter()
      return [mockSearch, mockSetSearchParams]
    },
    useMatch: (pattern: string) => {
      const params = mockMatch(pattern)
      return params ? { params } : null
    },
    useNavigate: () => mockNavigate,
    useNavigationType: () => {
      useRouter()
      return mockNavigationType
    },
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
  FeedbackButton: () => null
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
jest.mock('./roomOpenTiming', () => ({
  markRoomOpenStart: () => undefined,
  markRoomOpenShown: () => undefined
}))
jest.mock('./RoomList', () => ({
  RoomList: () => <nav aria-label="Rooms" />
}))

// Whole screens on real use cases: the first test also pays for the modules
jest.setTimeout(120_000)

const ME = '@me:test'
const ROOM = '!room:test'
const ROOT = '$root'

/** A mention, in the main timeline or (`isInThread`) in the thread. */
interface Named {
  id: string
  at: number
  isInThread?: boolean
}
const FIRST: Named = { id: '$first', at: 1000 }
const SECOND: Named = { id: '$second', at: 3000 }
const IN_THREAD: Named = { id: '$deep', at: 2000, isInThread: true }
const LATER_IN_THREAD: Named = { id: '$deeper', at: 4000, isInThread: true }
const TEXTS: Record<string, string> = {
  $first: 'first call for me',
  $second: 'second call for me',
  $deep: 'a call for me in the thread',
  $deeper: 'another call in the thread'
}

/** The read state of the room while these mentions are unread. */
function unread(...named: readonly Named[]): RoomReadState {
  const timeline = (inThread: boolean): TimelineReadState => {
    const mentions = named
      .filter(each => (each.isInThread ?? false) === inThread)
      .map(each => ({ eventId: each.id, at: each.at }))
    return {
      unreadCount: mentions.length,
      mentionCount: mentions.length,
      latestEventId: mentions.at(-1)?.eventId ?? null,
      ...(mentions.length > 0 ? { mentions } : {})
    }
  }
  return {
    roomId: ROOM,
    main: timeline(false),
    threads: named.some(each => each.isInThread)
      ? [{ threadId: ROOT, isParticipating: true, ...timeline(true) }]
      : []
  }
}

const said = (named: Named): Message =>
  aMessage({ id: named.id, text: TEXTS[named.id], sentAt: named.at })

/** The ids of the messages scrolled to, in order. */
let scrolledTo: string[] = []

interface Opened {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  /** The sync brings the read state with only these mentions unread. */
  sync: (...named: readonly Named[]) => Promise<void>
  /** The notifications of the room are set to this level. */
  setLevel: (level: NotificationLevel) => Promise<void>
}

/** Every read of the screen answered. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
    await new Promise(resolve => setTimeout(resolve, 0))
  })

/** The app on this repository, at the address of the router. */
function renderRooms(repository: InMemoryChatRepository): InMemoryAnalytics {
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
  // What LiveUpdates (mounted by App, not by RoomsScreen) does on a change
  repository.subscribe(changes => {
    void refreshChanges(client, ME, changes)
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(<RoomsScreen />)}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return analytics
}

async function openRoom(
  mentions: readonly Named[],
  {
    level = 'all',
    isReadStateBroken = false
  }: { level?: NotificationLevel; isReadStateBroken?: boolean } = {}
): Promise<Opened> {
  const root = aMessage({ id: ROOT, text: 'Lunch on Friday?', sentAt: 500 })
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
        notificationLevel: level
      }
    ],
    messages: { [ROOM]: [root, said(FIRST), said(SECOND)] },
    readStates: [unread(...mentions)]
  })
  repository.syncState = 'ready'
  repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: level })
  repository.seedThread(ROOT, [root, said(IN_THREAD), said(LATER_IN_THREAD)])
  if (isReadStateBroken) {
    repository.fetchRoomReadState = () => Promise.reject(new Error('broken'))
  }
  const analytics = renderRooms(repository)
  await settle()
  await within(conversation()).findByText(TEXTS.$second ?? '')
  await settle()
  return {
    repository,
    analytics,
    sync: async (...named) => {
      act(() => {
        repository.receiveReadState(unread(...named))
      })
      await settle()
    },
    setLevel: async next => {
      repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: next })
      act(() => {
        repository.notifyChange([{ kind: 'account', roomId: ROOM }])
      })
      await settle()
    }
  }
}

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
  Element.prototype.scrollTo = () => undefined
  // Its own class: a wheel (a MouseEvent) is no pointer
  globalThis.PointerEvent = class extends MouseEvent {} as never
})
beforeEach(() => {
  scrolledTo = []
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledTo.push(this.id)
  }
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
  mockPath = `/rooms/${ROOM}`
  mockSearch = new URLSearchParams()
  mockLocationState = null
  mockNavigationType = 'POP'
})

// What the user sees
const conversation = (): HTMLElement =>
  screen.getByRole('log', { name: 'chat.timeline' })
/** The accessible name of the button over `count` unread mentions. */
const nameFor = (count: number): string =>
  `chat.jumpToMention, chat.unreadMentions {"smart_count":${String(count)}}`
const findButton = (count: number): Promise<HTMLElement> =>
  screen.findByRole('button', { name: nameFor(count) })
const queryButton = (): HTMLElement | null =>
  screen.queryByTestId('jump-to-mention')
const press = async (count: number): Promise<void> => {
  const button = await findButton(count)
  scrolledTo = []
  fireEvent.click(button)
  await settle()
}
const isHighlighted = (log: HTMLElement, id: string): boolean =>
  within(log)
    .queryByText(TEXTS[id] ?? '')
    ?.closest('[data-message]')
    ?.hasAttribute('data-highlighted') === true
const threadWindows = (): HTMLElement[] =>
  screen.queryAllByRole('dialog', { name: 'chat.thread' })
const threadWindow = (): HTMLElement =>
  screen.getByRole('dialog', { name: 'chat.thread' })
const threadLog = (): HTMLElement =>
  within(threadWindow()).getByRole('log', { name: 'chat.threadTimeline' })
/** The thread window is unfolded, on this reply, scrolled to and highlighted. */
const expectThreadOn = async (id: string): Promise<void> => {
  await waitFor(() => {
    expect(threadWindows()).toHaveLength(1)
    expect(threadWindow().dataset.minimized).toBe('false')
    expect(isHighlighted(threadLog(), id)).toBe(true)
    expect(scrolledTo).toContain(`message-${id}`)
  })
}
/** The message of the conversation, scrolled to and highlighted. */
const expectConversationOn = async (id: string): Promise<void> => {
  await waitFor(() => {
    expect(isHighlighted(conversation(), id)).toBe(true)
    expect(scrolledTo).toContain(`message-${id}`)
  })
}

describe('the « @ » button of a room with unread mentions', () => {
  it('shows their number, in its name and on the screen, to a reader at the bottom', async () => {
    await openRoom([FIRST, SECOND])

    await findButton(2)

    const main = screen.getByRole('main', { name: 'regions.main' })
    expect(within(main).getByText('2')).toBeTruthy()
    expect(screen.queryByTestId('jump-to-latest')).toBeNull()
  })

  it('is a real button the keyboard reaches, with its test id', async () => {
    await openRoom([FIRST])

    const button = await findButton(1)

    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('tabindex')).not.toBe('-1')
    expect(button.getAttribute('title')).toBeNull()
    expect(button).toBe(queryButton())
  })

  it('says what it does in a tooltip', async () => {
    await openRoom([FIRST])

    fireEvent.mouseOver(await findButton(1))

    // `hidden`: jsdom lays nothing out, so the tip is told its button is off
    // screen; whether it is drawn is checked by the e2e
    const tip = await screen.findByRole(
      'tooltip',
      { hidden: true },
      { timeout: 3000 }
    )
    expect(tip.hasAttribute('data-popper-reference-hidden')).toBe(true)
    expect(tip.textContent).toBe('chat.jumpToMention')
  })

  it('shows for a mention in a thread alone, its window still folded (D692)', async () => {
    await openRoom([IN_THREAD])

    expect(await findButton(1)).toBeTruthy()
    expect(threadWindow().dataset.minimized).toBe('true')
  })

  it('shows beside « Jump to latest » for a reader gone up', async () => {
    await openRoom([FIRST])
    const log = conversation()
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      value: 1000
    })

    log.scrollTop = 0
    fireEvent.scroll(log)

    expect(
      await screen.findByRole('button', { name: 'chat.jumpToLatest' })
    ).toBeTruthy()
    expect(await findButton(1)).toBeTruthy()
  })

  it('comes when a mention arrives, and its number follows', async () => {
    const room = await openRoom([])
    expect(queryButton()).toBeNull()

    await room.sync(FIRST)
    expect(await findButton(1)).toBeTruthy()

    await room.sync(FIRST, SECOND)
    expect(await findButton(2)).toBeTruthy()
  })

  it('goes once no mention is left unread', async () => {
    const room = await openRoom([FIRST])
    await findButton(1)

    await room.sync()

    expect(queryButton()).toBeNull()
  })

  it('shows in a « mentions only » room', async () => {
    await openRoom([FIRST], { level: 'mentions' })

    expect(await findButton(1)).toBeTruthy()
  })

  it('goes once the room is set to notify nothing, and comes back', async () => {
    const room = await openRoom([FIRST])
    await findButton(1)

    await room.setLevel('none')
    expect(queryButton()).toBeNull()

    await room.setLevel('mentions')
    expect(await findButton(1)).toBeTruthy()
  })

  it('leaves the conversation as it is when the read state cannot be read', async () => {
    await openRoom([FIRST], { isReadStateBroken: true })

    expect(queryButton()).toBeNull()
    expect(within(conversation()).getByText(TEXTS.$first ?? '')).toBeTruthy()
  })
})

describe('a press of the « @ » button', () => {
  it('goes to the oldest unread mention, scrolled to and highlighted', async () => {
    await openRoom([FIRST, SECOND])

    await press(2)

    await expectConversationOn('$first')
    expect(isHighlighted(conversation(), '$second')).toBe(false)
    expect(threadWindows()).toHaveLength(0)
  })

  it('then goes to the next one, once the visited one is read', async () => {
    const room = await openRoom([FIRST, SECOND])
    await press(2)
    await room.sync(SECOND)

    await press(1)

    await expectConversationOn('$second')
  })

  it('goes to the next one when pressed again before the receipt arrived', async () => {
    await openRoom([FIRST, SECOND])
    await press(2)
    await expectConversationOn('$first')

    await press(2)

    await expectConversationOn('$second')
  })

  it('goes back to the oldest once all are visited, then to the next again', async () => {
    await openRoom([FIRST, SECOND])
    await press(2)
    await press(2)
    await expectConversationOn('$second')

    await press(2)
    await expectConversationOn('$first')

    await press(2)
    await expectConversationOn('$second')
  })

  it('jumps again to the single mention on a second press', async () => {
    await openRoom([FIRST])
    await press(1)
    await expectConversationOn('$first')

    await press(1)

    await expectConversationOn('$first')
  })

  it('jumps again to the single mention of a thread on a second press', async () => {
    await openRoom([IN_THREAD])
    await press(1)
    await expectThreadOn('$deep')

    await press(1)

    await expectThreadOn('$deep')
  })

  it('leaves the keyboard in the conversation once the button goes', async () => {
    const room = await openRoom([FIRST])
    const button = await findButton(1)
    act(() => {
      button.focus()
    })

    fireEvent.click(button)
    await settle()
    await room.sync()

    expect(queryButton()).toBeNull()
    expect(conversation().contains(document.activeElement)).toBe(true)
  })

  it('opens the thread of an older mention, unfolded, on the reply, before a newer one of the conversation', async () => {
    await openRoom([IN_THREAD, SECOND])
    await waitFor(() => {
      expect(threadWindow().dataset.minimized).toBe('true')
    })

    await press(2)

    await expectThreadOn('$deep')
    expect(isHighlighted(conversation(), '$second')).toBe(false)
  })

  it('goes to an older mention of the conversation before a newer one of a thread', async () => {
    const room = await openRoom([FIRST, IN_THREAD])

    await press(2)
    await expectConversationOn('$first')
    await room.sync(IN_THREAD)
    await press(1)

    await expectThreadOn('$deep')
  })

  it('opens the window of a thread the user does not follow, which none had opened', async () => {
    const room = await openRoom([])
    const state = unread(IN_THREAD)
    act(() => {
      room.repository.receiveReadState({
        ...state,
        threads: state.threads.map(thread => ({
          ...thread,
          isParticipating: false
        }))
      })
    })
    await settle()
    expect(threadWindows()).toHaveLength(0)

    await press(1)

    await expectThreadOn('$deep')
  })

  it('unfolds again a thread the user folded, on its next mention', async () => {
    const room = await openRoom([IN_THREAD, LATER_IN_THREAD])
    await press(2)
    await expectThreadOn('$deep')
    await room.sync(LATER_IN_THREAD)
    fireEvent.click(
      within(threadWindow()).getByRole('button', {
        name: 'chat.minimizeThread'
      })
    )
    await settle()
    expect(threadWindow().dataset.minimized).toBe('true')

    await press(1)

    await expectThreadOn('$deeper')
  })

  it.each([
    ['in the conversation', FIRST, false],
    ['in a thread', IN_THREAD, true]
  ])(
    'tells the analytics of a mention %s, with no content',
    async (_where, oldest, isThread) => {
      const { analytics } = await openRoom([oldest, LATER_IN_THREAD])

      await press(2)

      const told = analytics.events.filter(
        event => (event.name as string) === 'mention_jumped'
      )
      expect(told).toEqual([
        expect.objectContaining({ roomId: ROOM, isThread, count: 2 })
      ])
      // Ids, counts and enums only: never what was said, nor by whom
      expect(Object.keys(told[0] ?? {}).toSorted()).toEqual([
        'count',
        'input',
        'isThread',
        'name',
        'roomId'
      ])
    }
  )
})

// A mention received while away, or before a reload, far back: as the room
// opens, its history is read back to where the user stopped, and nothing is
// marked read before (Clément, 2026-11-27)
describe('a room opened with unread messages further back than it holds', () => {
  const OTHER = '!other:test'
  /** The height of a message, and of the list: five messages on screen. */
  const ROW = 100
  const SCREEN = 500

  /** `count` messages `$<name>0`, `$<name>1`…, of somebody else. */
  const run = (name: string, count: number): Message[] =>
    Array.from({ length: count }, (_, i) =>
      aMessage({ id: `$${name}${String(i)}`, text: `${name} ${String(i)}` })
    )

  /**
   * 40 messages: the user read the ten oldest (`$o…`); the first unread is
   * `$u0`, a mention stands eight messages later (`$first`, off the first
   * screen) and the latest message is another one (`$second`). The room holds
   * the ten latest.
   */
  const awayPages = (): Message[][] => {
    const unreadRun = run('u', 10)
    unreadRun[7] = said(FIRST)
    return [run('o', 10), unreadRun, run('v', 10)]
  }
  const latest = (): Message[] => [...run('w', 9), said(SECOND)]

  interface Away {
    repository: InMemoryChatRepository
    /** The messages the receipts sent went to, in order. */
    receipts: string[]
    /** The rooms whose unread history was asked for, in order. */
    asked: string[]
    /** Lets the history come, when it was held back. */
    release: () => Promise<void>
    held: (roomId?: string) => Promise<string[]>
  }

  async function openAway({
    olderPages = awayPages(),
    readPoint = '$o9',
    isHeldBack = false,
    failure
  }: {
    olderPages?: Message[][]
    readPoint?: string
    isHeldBack?: boolean
    failure?: 'refused' | 'rejected'
  } = {}): Promise<Away> {
    const repository = new InMemoryChatRepository({
      rooms: [ROOM, OTHER].map(id => aRoom({ id, hasName: true })),
      infos: [ROOM, OTHER].map(roomId => ({
        roomId,
        name: roomId === ROOM ? 'General' : 'Other',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all' as const
      })),
      messages: {
        [ROOM]: latest(),
        [OTHER]: [aMessage({ id: '$otherLatest' })]
      },
      olderPages: { [ROOM]: olderPages, [OTHER]: [run('x', 3)] }
    })
    repository.syncState = 'ready'
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'all' })
    repository.readPoints.set(ROOM, readPoint)
    repository.readPoints.set(OTHER, '$x0')

    // As the client computes it: over the messages it holds, after the
    // receipt, all of them while the receipt is not held (D510)
    const points = new Map([
      [ROOM, readPoint],
      [OTHER, '$x0']
    ])
    repository.fetchRoomReadState = async roomId => {
      const held = await repository.fetchRoomMessages(roomId)
      const from =
        held.findIndex(message => message.id === points.get(roomId)) + 1
      const unreadHeld = held.slice(from)
      const mentions = unreadHeld
        .filter(message => [FIRST.id, SECOND.id].includes(message.id))
        .map((message, i) => ({ eventId: message.id, at: i }))
      return {
        roomId,
        main: {
          unreadCount: unreadHeld.length,
          mentionCount: mentions.length,
          latestEventId: held.at(-1)?.id ?? null,
          ...(mentions.length > 0 ? { mentions } : {})
        },
        threads: []
      }
    }
    const receipts: string[] = []
    repository.saveReadReceipts = (roomId, targets) => {
      for (const { eventId } of targets) {
        receipts.push(eventId)
        points.set(roomId, eventId)
      }
      repository.notifyChange([{ kind: 'receipt', roomId }])
      return Promise.resolve({ ok: true })
    }

    let open: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      open = resolve
    })
    if (!isHeldBack) open()
    const asked: string[] = []
    const load = repository.saveUnreadHistory.bind(repository)
    repository.saveUnreadHistory = async roomId => {
      asked.push(roomId)
      // The next room answers at once
      if (roomId === ROOM) await gate
      if (failure === 'rejected') throw new Error('offline')
      if (failure === 'refused') return { ok: false, error: 'request_failed' }
      return load(roomId)
    }

    renderRooms(repository)
    await wait()
    return {
      repository,
      receipts,
      asked,
      release: async () => {
        open()
        await wait()
      },
      held: async (roomId = ROOM) =>
        (await repository.fetchRoomMessages(roomId)).map(message => message.id)
    }
  }

  /** The clock is Jest's: nothing waits for real. */
  let isClockFaked = false
  /**
   * By default longer than the 200 ms a timeline settles before it is read
   * (D575).
   */
  const wait = (ms = 600): Promise<void> =>
    act(async () => {
      if (isClockFaked) await jest.advanceTimersByTimeAsync(ms)
      else await new Promise(resolve => setTimeout(resolve, ms))
    })

  // A list of 500 px of messages of 100 px each: jsdom lays nothing out
  beforeEach(() => {
    const scrolls = new WeakMap<Element, number>()
    const isList = (element: Element): boolean =>
      element.getAttribute('data-testid') === 'timeline'
    const rowsOf = (list: Element): Element[] => [
      ...list.querySelectorAll('[data-message]')
    ]
    const heightOf = (list: Element): number => rowsOf(list).length * ROW
    const topOf = (element: Element): number => {
      const list = element.closest('[data-testid="timeline"]')
      if (!list || list === element) return 0
      if (element.getAttribute('role') === 'separator') {
        const next = element.nextElementSibling
        return next ? topOf(next) - 20 : 0
      }
      const row = element.closest('[data-message]')
      return row
        ? rowsOf(list).indexOf(row) * ROW - (scrolls.get(list) ?? 0)
        : 0
    }
    jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const top = topOf(this)
        const height = this.closest('[data-message]') ? ROW : SCREEN
        return { top, bottom: top + height, left: 0, right: 800 } as DOMRect
      })
    jest
      .spyOn(Element.prototype, 'clientHeight', 'get')
      .mockImplementation(function (this: Element) {
        return isList(this) ? SCREEN : 0
      })
    jest
      .spyOn(Element.prototype, 'scrollHeight', 'get')
      .mockImplementation(function (this: Element) {
        return isList(this) ? heightOf(this) : 0
      })
    jest
      .spyOn(Element.prototype, 'scrollTop', 'get')
      .mockImplementation(function (this: Element) {
        return scrolls.get(this) ?? 0
      })
    jest
      .spyOn(Element.prototype, 'scrollTop', 'set')
      .mockImplementation(function (this: Element, value: number) {
        const end = Math.max(0, heightOf(this) - SCREEN)
        scrolls.set(this, Math.min(Math.max(0, value), end))
      })
    jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    document.elementFromPoint = () => null
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  const row = (id: string): HTMLElement => {
    const element = document.getElementById(`message-${id}`)
    if (!element) throw new Error(`${id} is not in the page`)
    return element
  }
  /** The room opened with this message first: under « New messages », on top. */
  const expectOpenedAt = async (
    id: string,
    before: string | null
  ): Promise<void> => {
    await waitFor(() => {
      const divider = within(conversation()).getByText('chat.newMessages')
      const follows = (a: Node, b: Node): boolean =>
        Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      expect(follows(divider, row(id))).toBe(true)
      if (before) expect(follows(row(before), divider)).toBe(true)
      const { top } = row(id).getBoundingClientRect()
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top).toBeLessThan(ROW)
    })
  }

  // By its test id, then its name: a search by role over this many messages
  // takes tens of seconds in jsdom
  const expectTwoMentions = (): Promise<void> =>
    waitFor(() => {
      expect(queryButton()?.getAttribute('aria-label')).toBe(nameFor(2))
    })

  it('counts in the « @ » button a mention received while away, far back', async () => {
    await openAway()

    await expectTwoMentions()
  })

  it('opens at the true first unread message', async () => {
    const room = await openAway({ isHeldBack: true })

    await room.release()

    await expectOpenedAt('$u0', '$o9')
  })

  it('goes to the oldest mention, far back, on a press', async () => {
    await openAway()
    await expectTwoMentions()
    scrolledTo = []

    fireEvent.click(screen.getByTestId('jump-to-mention'))

    await expectConversationOn('$first')
  })

  it('sends no read receipt before the history is loaded, then reads only what shows', async () => {
    const room = await openAway({ isHeldBack: true })
    // The user is there, and uses the page
    fireEvent.keyDown(window)
    await wait()

    expect(room.receipts).toEqual([])

    await room.release()

    await waitFor(() => {
      expect(room.receipts.length).toBeGreaterThan(0)
    })
    await expectOpenedAt('$u0', '$o9')
    const onScreen = ['$u0', '$u1', '$u2', '$u3', '$u4']
    expect(room.receipts.filter(id => !onScreen.includes(id))).toEqual([])
    // Not shown yet: still to reach
    await expectTwoMentions()
  })

  it('opens at the oldest loaded message when the user stopped more than 300 messages back', async () => {
    const olderPages = Array.from({ length: 12 }, (_, page) =>
      run(`p${String(page)}n`, 30)
    )
    const room = await openAway({ olderPages, readPoint: '$p0n0' })

    await waitFor(async () => {
      expect((await room.held()).length).toBeGreaterThanOrEqual(270)
    })
    await wait()
    const held = await room.held()
    expect(held.length).toBeLessThanOrEqual(330)
    await expectOpenedAt(held[0] ?? '', null)
    const onScreen = held.slice(0, 5)
    expect(room.receipts.filter(id => !onScreen.includes(id))).toEqual([])
  })

  it('loads nothing when what the user read is already held, and reads as it shows', async () => {
    const room = await openAway({ readPoint: '$w3' })

    await waitFor(() => {
      expect(room.receipts.length).toBeGreaterThan(0)
    })
    expect(await room.held()).toEqual(latest().map(message => message.id))
    await expectOpenedAt('$w4', '$w3')
  })

  it('loads the history of the opened room alone, once, whatever the sync brings', async () => {
    const room = await openAway()
    act(() => {
      room.repository.notifyChange()
    })
    await wait()
    act(() => {
      room.repository.notifyChange([{ kind: 'receipt', roomId: ROOM }])
    })
    await wait()

    expect(room.asked).toEqual([ROOM])
    expect(await room.held(OTHER)).toEqual(['$otherLatest'])
  })

  it.each(['refused' as const, 'rejected' as const])(
    'opens as before when the history load is %s',
    async failure => {
      const room = await openAway({ failure })

      expect(room.asked).toEqual([ROOM])
      expect(within(conversation()).getByText(TEXTS.$second ?? '')).toBeTruthy()
      expect(screen.getByRole('textbox')).toBeTruthy()
      await waitFor(() => {
        expect(room.receipts.length).toBeGreaterThan(0)
      })
    }
  )

  describe('while the history is on its way', () => {
    /** Who watches which sizes, for `resize`. */
    let watchers: { told: () => void; targets: Element[] }[] = []
    const stillObserver = globalThis.ResizeObserver
    beforeEach(() => {
      jest.useFakeTimers()
      isClockFaked = true
      watchers = []
      globalThis.ResizeObserver = class {
        readonly #watcher: (typeof watchers)[number]
        constructor(callback: ResizeObserverCallback) {
          this.#watcher = {
            told: () => {
              callback([], this)
            },
            targets: []
          }
          watchers.push(this.#watcher)
        }
        observe(target: Element): void {
          this.#watcher.targets.push(target)
        }
        unobserve(): void {
          // nothing to forget
        }
        disconnect(): void {
          this.#watcher.targets = []
        }
      }
    })
    afterEach(() => {
      globalThis.ResizeObserver = stillObserver
      jest.useRealTimers()
      isClockFaked = false
    })

    /** What a browser does once messages changed the height of the list. */
    const resize = (): void => {
      act(() => {
        for (const watcher of watchers) {
          if (watcher.targets.includes(list())) watcher.told()
        }
      })
    }
    const list = (): HTMLElement => screen.getByTestId('timeline')
    /** The first message fully on screen, and how far down it stands. */
    const firstOnScreen = (): { id: string; top: number } => {
      const found = [...list().querySelectorAll('[data-message]')].find(
        element => element.getBoundingClientRect().top >= 0
      )
      if (!found) throw new Error('no message on screen')
      return { id: found.id, top: found.getBoundingClientRect().top }
    }

    it('opens as before after 5 s without an answer, and reads as it shows', async () => {
      const room = await openAway({ isHeldBack: true })
      fireEvent.keyDown(window)
      // 4.5 s since the room opened
      await wait(3900)
      expect(room.receipts).toEqual([])

      await wait(600)
      await wait()

      await expectOpenedAt('$w0', null)
      expect(room.receipts.length).toBeGreaterThan(0)
      const onScreen = ['$w0', '$w1', '$w2', '$w3', '$w4']
      expect(room.receipts.filter(id => !onScreen.includes(id))).toEqual([])
    })

    it('never moves the reader when the answer comes after 5 s', async () => {
      const room = await openAway({ isHeldBack: true })
      await wait(5000)
      await expectOpenedAt('$w0', null)
      const before = firstOnScreen()
      const sent = [...room.receipts]

      await room.release()
      await wait()
      resize()
      await wait()

      expect(await room.held()).toContain('$u0')
      // The same message first; 20 px: the room kept for « New messages »,
      // which had none to show above the oldest message held
      const after = firstOnScreen()
      expect(after.id).toBe(before.id)
      expect(after.top - before.top).toBeLessThanOrEqual(20)
      // Nothing else came on screen: nothing more is read
      expect(room.receipts).toEqual(sent)
    })

    it.each([
      ['the wheel', (target: HTMLElement) => fireEvent.wheel(target)],
      [
        'the keyboard',
        (target: HTMLElement) => fireEvent.keyDown(target, { key: 'PageUp' })
      ]
    ])(
      'does not move a reader who scrolled with %s during the load',
      async (_how, move) => {
        const room = await openAway({ isHeldBack: true })
        move(list())
        list().scrollTop = 200
        fireEvent.scroll(list())
        await wait(100)
        const before = firstOnScreen()
        expect(before).toEqual({ id: 'message-$w2', top: 0 })

        await room.release()
        await wait()
        resize()
        await wait()

        expect(await room.held()).toContain('$u0')
        expect(firstOnScreen()).toEqual(before)
        const onScreen = ['$w2', '$w3', '$w4', '$w5', '$w6']
        expect(room.receipts.filter(id => !onScreen.includes(id))).toEqual([])
      }
    )

    it.each([
      ['answers soon after', 0],
      ['answers more than 5 s later', 6000]
    ])(
      'sends no receipt for a room left during the load, which %s, and leaves the next one alone',
      async (_what, silence) => {
        const room = await openAway({ isHeldBack: true })

        act(() => {
          mockNavigate(`/rooms/${OTHER}`)
        })
        await wait()
        await wait()

        // The next room opens on its own history, without waiting: its four
        // messages fit the screen, « New messages » above the first unread
        const divider = within(conversation()).getByText('chat.newMessages')
        expect(row('$x0').compareDocumentPosition(divider)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING
        )
        expect(divider.compareDocumentPosition(row('$x1'))).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING
        )
        expect(room.asked).toEqual([ROOM, OTHER])
        const before = firstOnScreen()

        await wait(silence)
        await room.release()
        await wait()

        const ofOther = await room.held(OTHER)
        expect(room.receipts.length).toBeGreaterThan(0)
        expect(room.receipts.filter(id => !ofOther.includes(id))).toEqual([])
        expect(firstOnScreen()).toEqual(before)
        expect(
          within(conversation()).queryByText(TEXTS.$second ?? '')
        ).toBeNull()
      }
    )
  })
})
