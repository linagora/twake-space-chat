/** @jest-environment jsdom */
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
import { saveDisplayPreferences } from './displayPreferences'

let mockPath = '/'
let mockSearch = new URLSearchParams()
let mockLocationState: unknown = null
let mockLocationKey = 0
let mockPushed: string[] = []
let mockDefersNavigation = false
let mockPendingNavigation: (() => void) | null = null
function mockNavigate(
  to: string | number | { pathname?: string; search?: string },
  options?: { state?: unknown }
): void {
  if (typeof to === 'number') return
  if (mockDefersNavigation) {
    mockPendingNavigation = () => {
      mockPendingNavigation = null
      mockDefersNavigation = false
      mockNavigate(to, options)
      mockDefersNavigation = true
    }
    return
  }
  if (typeof to === 'string') mockPushed.push(to)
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

jest.setTimeout(120_000)

const ME = '@me:test'
const BOB = '@bob:test'
const ALICE = '@alice:test'
const ROOM = '!room:test'
const ROOT = '$root'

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

interface Screen {
  repository: InMemoryChatRepository
}

async function openThread({
  mayPost = true,
  levelPending = false,
  withQuote = false,
  quoteOf = '$reply',
  alias
}: {
  mayPost?: boolean
  levelPending?: boolean
  withQuote?: boolean
  quoteOf?: string
  alias?: string
} = {}): Promise<Screen> {
  mockPath = `/rooms/${ROOM}`
  mockSearch = new URLSearchParams(`thread=${ROOT}`)
  mockLocationState = null
  mockPushed = []
  const root = aMessage({
    id: ROOT,
    text: 'Lunch on Friday?',
    senderId: BOB,
    senderName: 'Bob'
  })
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: ROOM,
        hasName: true,
        ...(alias ? { alias } : {}),
        ...(mayPost ? {} : { kind: 'broadcast', postPowerLevel: 50 })
      })
    ],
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
    messages: { [ROOM]: [root] }
  })
  repository.syncState = 'ready'
  repository.seedThread(ROOT, [
    root,
    aMessage({
      id: '$reply',
      text: 'Why not',
      senderId: BOB,
      senderName: 'Bob'
    }),
    aMessage({
      id: '$mine',
      text: 'I am in',
      senderId: ME,
      senderName: 'Me',
      isOwn: true,
      lastReadBy: [
        { userId: ALICE, name: 'Alice', avatarUrl: null, readAt: null }
      ]
    }),
    ...(withQuote
      ? [
          aMessage({
            id: '$quoting',
            text: 'Quoting you',
            senderId: ALICE,
            senderName: 'Alice',
            replyTo: {
              messageId: quoteOf,
              senderName: 'Bob',
              text: 'Original words'
            }
          })
        ]
      : [])
  ])
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, NO_PERMISSIONS)
  if (levelPending) {
    roomManagement.fetchPermissions = () => new Promise(() => undefined)
  }
  roomManagement.members.set(ROOM, [
    member(ME, 'Me'),
    member(BOB, 'Bob'),
    member(ALICE, 'Alice')
  ])
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  mockLiveUpdate = () => client.invalidateQueries()
  const tree = (): ReactElement => (
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(<RoomsScreen />)}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  mockRerender = () => {
    rerender(themed(tree()))
  }
  await settle()
  await waitFor(() => {
    expect(threadReply('Why not')).toBeTruthy()
  })
  return { repository }
}
let mockRerender = (): void => undefined
let mockLiveUpdate = (): Promise<void> => Promise.resolve()

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
    mockPendingNavigation?.()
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
  URL.createObjectURL = () => 'blob:test'
  URL.revokeObjectURL = () => undefined
  Object.defineProperty(File.prototype, 'arrayBuffer', {
    configurable: true,
    value: () => Promise.resolve(new ArrayBuffer(1))
  })
})
beforeEach(() => {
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

const threadWindow = (): HTMLElement =>
  screen.getByRole('dialog', { name: 'chat.thread' })
const threadTimeline = (): HTMLElement =>
  within(threadWindow()).getByRole('log', { name: 'chat.threadTimeline' })
const threadField = (): HTMLElement =>
  within(threadWindow()).getByRole('textbox', { name: 'chat.replyInThread' })
const threadReply = (text: string): HTMLElement => {
  const found = within(threadTimeline())
    .getAllByRole('article')
    .filter(each => within(each).queryByText(text) !== null)
    .at(-1)
  if (!found) throw new Error(`no message « ${text} » in the thread`)
  return found
}
const openMenuOf = async (text: string): Promise<HTMLElement> => {
  fireEvent.click(
    within(threadReply(text)).getByRole('button', { name: 'chat.actions' })
  )
  await settle()
  return screen.getByRole('menu')
}
const replyBar = (): HTMLElement | null =>
  within(threadWindow()).queryByTestId('composer-context')

const typeInto = (field: HTMLElement, value: string): void => {
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}
const sendInThread = async (text: string): Promise<void> => {
  typeInto(threadField(), text)
  fireEvent.click(
    within(threadWindow()).getByRole('button', { name: 'common.send' })
  )
  await settle()
  await act(() => mockLiveUpdate())
  await settle()
}
const replyFromMenu = async (text: string): Promise<void> => {
  const menu = await openMenuOf(text)
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'chat.reply' }))
  await settle()
}

describe('Reply inside a thread, as in the room (D88 reversed)', () => {
  it('offers « Reply » in the menu of a message of someone else', async () => {
    await openThread()

    const menu = await openMenuOf('Why not')

    expect(
      within(menu)
        .getByRole('menuitem', { name: 'chat.reply' })
        .getAttribute('data-testid')
    ).toBe('message-reply')
  })

  it('offers « Reply » in the menu of a message of the user too', async () => {
    await openThread()

    const menu = await openMenuOf('I am in')

    expect(
      within(menu).queryByRole('menuitem', { name: 'chat.reply' })
    ).not.toBeNull()
  })

  it('offers « Reply » in the menu opened by a right click on the message', async () => {
    await openThread()

    fireEvent.contextMenu(within(threadReply('Why not')).getByText('Why not'), {
      button: 2,
      clientX: 120,
      clientY: 200
    })
    await settle()

    expect(
      within(screen.getByRole('menu')).queryByRole('menuitem', {
        name: 'chat.reply'
      })
    ).not.toBeNull()
  })

  it('offers « Reply » beside the message on hover', async () => {
    await openThread()

    expect(
      within(threadReply('Why not'))
        .getByRole('button', { name: 'chat.reply' })
        .getAttribute('data-testid')
    ).toBe('message-reply-quick')
  })

  it('shows « Replying to » the author in the thread composer once « Reply » is pressed', async () => {
    await openThread()

    await replyFromMenu('Why not')

    const bar = within(threadWindow()).getByTestId('composer-context')
    expect(within(bar).getByText('chat.replyingTo {"name":"Bob"}')).toBeTruthy()
    expect(within(bar).getByText('Why not')).toBeTruthy()
    expect(
      screen
        .queryAllByTestId('composer-context')
        .filter(each => !threadWindow().contains(each))
    ).toEqual([])
  })

  it('starts the reply from the hover button too', async () => {
    await openThread()

    fireEvent.click(
      within(threadReply('Why not')).getByRole('button', { name: 'chat.reply' })
    )
    await settle()

    expect(replyBar()).not.toBeNull()
  })

  it('sends the reply into the thread, where its bubble quotes the message answered', async () => {
    const { repository } = await openThread()
    await replyFromMenu('Why not')

    await sendInThread('Count me in')

    await waitFor(() => {
      expect(
        within(threadReply('Count me in')).getByTestId('message-quote')
          .textContent
      ).toContain('Why not')
    })
    expect(repository.threadReplies).toEqual([
      expect.objectContaining({
        threadId: ROOT,
        text: 'Count me in',
        replyToId: '$reply'
      })
    ])
    expect(repository.sentMessages).toEqual([])
    expect(replyBar()).toBeNull()
  })

  it('sends without a quote once the reply is cancelled', async () => {
    const { repository } = await openThread()
    await replyFromMenu('Why not')

    fireEvent.click(
      within(threadWindow()).getByRole('button', { name: 'common.cancel' })
    )
    await settle()
    expect(replyBar()).toBeNull()
    await sendInThread('Count me in')

    await waitFor(() => {
      expect(repository.threadReplies).toEqual([
        expect.objectContaining({ text: 'Count me in', replyToId: null })
      ])
    })
  })

  it('sends a file dropped during the reply as an answer to the message, in the thread', async () => {
    const { repository } = await openThread()
    await replyFromMenu('Why not')
    const notes = new File(['x'], 'notes.pdf', { type: 'application/pdf' })

    fireEvent.drop(within(threadWindow()).getByTestId('drop-zone'), {
      dataTransfer: { types: ['Files'], files: [notes] }
    })
    await settle()
    fireEvent.click(
      within(threadWindow()).getByRole('button', { name: 'common.send' })
    )

    await waitFor(() => {
      expect(repository.sentAttachments).toEqual([
        expect.objectContaining({ threadId: ROOT, replyToId: '$reply' })
      ])
    })
  })

  it('offers no « Reply » where the user may not post', async () => {
    await openThread({ mayPost: false })

    expect(
      within(threadReply('Why not')).queryByRole('button', {
        name: 'chat.reply'
      })
    ).toBeNull()
    const menu = await openMenuOf('Why not')
    expect(
      within(menu).queryByRole('menuitem', { name: 'chat.reply' })
    ).toBeNull()
  })

  it('offers « Reply » while the power level of the user is not read yet, as the room does', async () => {
    await openThread({ mayPost: false, levelPending: true })

    expect(
      within(threadReply('Why not')).queryByRole('button', {
        name: 'chat.reply'
      })
    ).not.toBeNull()
  })
})

describe('Who has seen a reply of the thread (D470)', () => {
  afterEach(() => {
    saveDisplayPreferences({ seenStyle: 'ticks' })
  })

  it('shows the avatars of the readers under the reply they read', async () => {
    saveDisplayPreferences({ seenStyle: 'avatars' })
    await openThread()

    expect(
      within(threadReply('I am in')).getByRole('img', {
        name: 'chat.seenByNames {"names":"Alice"}'
      })
    ).toBeTruthy()
    expect(within(threadReply('Why not')).queryByTestId('seen-by')).toBeNull()
  })
})

describe('The quote of a reply, in the window of a thread', () => {
  it('goes to the root in the room when the quote is the root of the thread', async () => {
    await openThread({ withQuote: true, quoteOf: ROOT })
    mockPath = '/rooms/!other:test'
    await settle()

    fireEvent.click(
      within(threadReply('Quoting you')).getByText('Original words')
    )

    expect(mockPushed.at(-1)).toBe(
      `/rooms/${encodeURIComponent(ROOM)}?event=${ROOT.replace('$', '%24')}`
    )
  })

  it('goes to the reply in its thread when the quote is another reply, hidden from the main timeline', async () => {
    await openThread({ withQuote: true })
    mockPath = '/rooms/!other:test'
    await settle()

    fireEvent.click(
      within(threadReply('Quoting you')).getByText('Original words')
    )

    expect(mockPushed.at(-1)).toBe(
      `/rooms/${encodeURIComponent(ROOM)}?thread=${encodeURIComponent(ROOT)}&event=${encodeURIComponent('$reply')}`
    )
  })
})

describe('Going to the room from an expanded thread (D406)', () => {
  const expandThread = async (): Promise<void> => {
    fireEvent.click(screen.getByTestId('thread-expand'))
    await settle()
    expect(screen.queryByRole('log', { name: 'chat.timeline' })).toBeNull()
  }
  const expectWindowBesideConversation = async (): Promise<void> => {
    await settle()
    expect(screen.getByRole('log', { name: 'chat.timeline' })).toBeTruthy()
    expect(
      screen.getByRole('textbox', { name: 'chat.replyInThread' })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'chat.expandThread' })
    ).toBeTruthy()
    expect(mockPushed.at(-1)).toContain(`event=${encodeURIComponent(ROOT)}`)
  }

  it('shows the conversation at the root once « Thread in <room> » is pressed', async () => {
    await openThread()
    await expandThread()

    fireEvent.click(screen.getByTestId('thread-room-link'))

    await expectWindowBesideConversation()
  })

  it('shows the conversation at the root once « Go to original message » is chosen', async () => {
    await openThread()
    await expandThread()

    fireEvent.click(screen.getByRole('button', { name: 'chat.moreActions' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'chat.goToOriginalMessage' })
    )

    await expectWindowBesideConversation()
  })

  it('shows the conversation once a quote of the thread is pressed', async () => {
    await openThread({ withQuote: true, quoteOf: ROOT })
    await expandThread()

    fireEvent.click(
      within(
        screen.getByRole('log', { name: 'chat.threadTimeline' })
      ).getByText('Original words')
    )

    await expectWindowBesideConversation()
  })
})

describe('Expanding the window of a thread of another room (#1809)', () => {
  beforeEach(() => {
    mockDefersNavigation = true
  })
  afterEach(() => {
    mockDefersNavigation = false
    mockPendingNavigation = null
  })
  const awayAt = async (path: string): Promise<void> => {
    await openThread()
    mockPath = path
    mockSearch = new URLSearchParams()
    await settle()
  }
  const expand = async (): Promise<void> => {
    fireEvent.click(screen.getByTestId('thread-expand'))
    await settle()
    await settle()
  }
  const expectExpandedInItsRoom = (): void => {
    expect(
      screen.getByRole('button', { name: 'chat.shrinkThread' })
    ).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'chat.thread' })).toBeNull()
    expect(screen.queryByRole('log', { name: 'chat.timeline' })).toBeNull()
    expect(mockPath).toBe(`/rooms/${encodeURIComponent(ROOM)}`)
  }

  it('opens the room at the root, which the conversation shows once the thread is shrunk', async () => {
    await awayAt('/rooms/!other:test')

    await expand()

    expect(mockPushed.at(-1)).toBe(
      `/rooms/${encodeURIComponent(ROOM)}?event=${encodeURIComponent(ROOT)}`
    )
  })

  it('names the thread too from a frame of another room, for the tab its room opens in', async () => {
    await awayAt('/embed/rooms/!other:test')

    await expand()

    expect(mockPushed.at(-1)).toBe(
      `/rooms/${encodeURIComponent(ROOM)}?thread=${encodeURIComponent(ROOT)}&event=${encodeURIComponent(ROOT)}`
    )
  })

  it('opens the room of the thread and shows the thread full screen', async () => {
    await awayAt('/rooms/!other:test')

    await expand()

    expectExpandedInItsRoom()
  })

  it('does the same from a screen that is no room', async () => {
    await awayAt('/activity')

    await expand()

    expectExpandedInItsRoom()
  })

  it('sends the thread back to its window, beside its room, once shrunk', async () => {
    await awayAt('/rooms/!other:test')
    await expand()

    fireEvent.click(screen.getByRole('button', { name: 'chat.shrinkThread' }))
    await settle()

    expect(screen.getByRole('log', { name: 'chat.timeline' })).toBeTruthy()
    expect(threadWindow()).toBeTruthy()
  })
})

describe('Expanding the window of a thread of the room on screen (#1809)', () => {
  const expandAt = async (path: string, alias?: string): Promise<void> => {
    await openThread({ alias })
    mockPath = path
    mockSearch = new URLSearchParams()
    await settle()
    mockPushed = []
    fireEvent.click(screen.getByTestId('thread-expand'))
    await settle()
    await settle()
  }

  it('stays on the address of the room when the room is opened by its alias', async () => {
    await expandAt(
      `/rooms/${encodeURIComponent('#general:test')}`,
      '#general:test'
    )

    expect(
      screen.getByRole('button', { name: 'chat.shrinkThread' })
    ).toBeTruthy()
    expect(mockPushed).toEqual([])
  })

  it('leaves Create for the room and shows the thread full screen', async () => {
    await expandAt(`/rooms/${ROOM}/new`)

    expect(
      screen.getByRole('button', { name: 'chat.shrinkThread' })
    ).toBeTruthy()
    expect(mockPath).toBe(`/rooms/${encodeURIComponent(ROOM)}`)
  })

  it.each(['/settings', '/activity'])(
    'sends the expanded thread back to its window once the user goes to %s',
    async path => {
      await expandAt(`/rooms/${ROOM}`)
      expect(
        screen.getByRole('button', { name: 'chat.shrinkThread' })
      ).toBeTruthy()

      mockPath = path
      await settle()

      expect(
        within(threadWindow()).getByRole('button', {
          name: 'chat.expandThread'
        })
      ).toBeTruthy()
    }
  )
})
