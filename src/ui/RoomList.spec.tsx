/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import type * as ReactModule from 'react'
import { createElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import type * as RoomRowModule from '@/ds/RoomRow/RoomRow'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'
import { itShowsItsBarWhileScrolling } from '@/test/barShownOnScroll'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS. The
// path is a store: a navigation renders what reads it, as the router does
const mockRoute = {
  path: '/rooms/!room0',
  // The state of the navigation that came back to the list
  state: null as unknown,
  listeners: new Set<() => void>(),
  go: (path: string): void => {
    mockRoute.path = path
    for (const listener of mockRoute.listeners) listener()
  },
  subscribe: (listener: () => void): (() => void) => {
    mockRoute.listeners.add(listener)
    return () => mockRoute.listeners.delete(listener)
  }
}
jest.mock('react-router', () => {
  const react = jest.requireActual<typeof ReactModule>('react')
  const usePath = (): string =>
    react.useSyncExternalStore(mockRoute.subscribe, () => mockRoute.path)
  return {
    useLocation: () => ({
      pathname: usePath(),
      search: '',
      state: mockRoute.state
    }),
    useMatch: () => {
      const found = /^\/rooms\/([^/]+)$/.exec(usePath())
      return found ? { params: { roomId: found[1] } } : null
    },
    useNavigate: () => () => undefined
  }
})

// Every draw of a row, by its name: what a change costs the list
const mockDrawn: string[] = []
jest.mock('@/ds/RoomRow/RoomRow', () => {
  const actual = jest.requireActual<typeof RoomRowModule>(
    '@/ds/RoomRow/RoomRow'
  )
  return {
    ...actual,
    RoomRow: (props: RoomRowProps) => {
      mockDrawn.push(props.name)
      return createElement(actual.RoomRow, props)
    }
  }
})

const mockT = (key: string): string => key
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: mockT, lang: 'en' })
}))
const mockLoadMore = jest.fn(() => Promise.resolve())
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  // « Do not disturb », the master push rule of the account: off here
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: { searchContacts: null },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchSyncState: () => Promise.resolve('ready'),
    fetchRoomListProgress: () =>
      Promise.resolve({ shown: 20, total: 20, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: mockLoadMore,
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
const mockFolders = {
  folders: [] as unknown[],
  remove: () => Promise.resolve()
}
jest.mock('./useFolders', () => ({
  useFolders: () => mockFolders,
  // A user folder reads as its name, as on screen
  folderLabel: (folder: { name: string }) => folder.name,
  folderEditPath: () => ''
}))
const mockDisplay = {
  density: 'comfortable',
  clock: '24h',
  roomOrder: 'recent'
}
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => mockDisplay
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
const mockNoCalls = new Map()
const mockVoiceToggle = { toggle: () => undefined, error: null }
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => mockNoCalls,
  useToggleVoiceRoom: () => mockVoiceToggle,
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
// Its search field needs the i18n of twake-mui; the rows are under test
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: () => null
}))

const entry = (index: number, sentAt: number): RoomListEntry => ({
  room: aRoom({ id: `!room${String(index)}`, name: `Room ${String(index)}` }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: sentAt,
  lastMessage: {
    kind: 'text',
    text: `Message ${String(index)}`,
    senderName: 'Bob',
    isOwn: false,
    sentAt,
    tick: null
  },
  notificationLevel: 'all'
})

/** What the worker sends: a copy of every entry, never the same objects. */
const copied = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const rooms = Array.from({ length: 20 }, (_, index) =>
  entry(index, 1_000_000 - index)
)

async function renderList(): Promise<QueryClient> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), copied(rooms))
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  expect(await screen.findAllByTestId('room-row')).toHaveLength(rooms.length)
  mockDrawn.length = 0
  return client
}

describe('RoomList', () => {
  afterEach(() => {
    mockFolders.folders.length = 0
  })

  // Clément, 2026-11-19: the selected row is as far from the left edge as from
  // the right one, where the scrollbar sits: the gutter is kept on both sides
  it('keeps the scrollbar gutter on both edges of the list', async () => {
    await renderList()
    const list = screen.getByTestId('room-list')
    const classes = [...list.classList]
    const gutters = [...document.styleSheets]
      .flatMap(sheet => [...sheet.cssRules])
      .filter(
        (rule): rule is CSSStyleRule =>
          rule instanceof CSSStyleRule &&
          classes.some(c => rule.selectorText === `.${c}`)
      )
      .map(rule => rule.cssText)
    expect(gutters.join(' ')).toMatch(/scrollbar-gutter:\s*stable both-edges/)
  })

  // Clément, 2026-11-19: the list no longer shows its bar all the time, it
  // shows it while it scrolls, as the conversation does
  itShowsItsBarWhileScrolling(async () => {
    await renderList()
    return screen.getByTestId('room-list')
  })

  it('draws no row again when it scrolls, nor when its bar goes', async () => {
    await renderList()
    const list = screen.getByTestId('room-list')
    jest.useFakeTimers()
    try {
      fireEvent.scroll(list)
      act(() => {
        jest.advanceTimersByTime(2000)
      })
    } finally {
      jest.useRealTimers()
    }

    expect(mockDrawn).toEqual([])
  })

  it('shows a skeleton, no row, until the first sync is read (D518)', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    // What the use case answers until the first sync is read
    client.setQueryData(chatKeys.rooms('account'), [])
    client.setQueryData(chatKeys.sync('account'), 'initial')
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )

    expect(await screen.findByTestId('room-list')).toBeTruthy()
    expect(screen.queryAllByTestId('room-row')).toHaveLength(0)
    expect(screen.getByTestId('room-list-skeleton')).toBeTruthy()

    act(() => {
      client.setQueryData(chatKeys.rooms('account'), copied(rooms))
      client.setQueryData(chatKeys.sync('account'), 'ready')
    })

    expect(await screen.findAllByTestId('room-row')).toHaveLength(rooms.length)
    expect(screen.queryByTestId('room-list-skeleton')).toBeNull()
  })

  it('keeps the skeleton while the window holds no room, then says what is still loading', async () => {
    const observed: IntersectionObserverCallback[] = []
    const original = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = '0px'
      readonly scrollMargin = '0px'
      readonly thresholds = [0]
      constructor(callback: IntersectionObserverCallback) {
        observed.push(callback)
      }
      observe(): void {
        // the test says when it is in view
      }
      unobserve(): void {
        // nothing observed for real
      }
      disconnect(): void {
        // nothing observed for real
      }
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), [])
    client.setQueryData(chatKeys.sync('account'), 'ready')
    client.setQueryData(chatKeys.roomListProgress('account'), {
      shown: 0,
      total: 120,
      isLoadingMore: false
    })
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )
    expect(await screen.findByTestId('room-list-skeleton')).toBeTruthy()

    act(() => {
      client.setQueryData(chatKeys.rooms('account'), copied(rooms))
      client.setQueryData(chatKeys.roomListProgress('account'), {
        shown: 100,
        total: 120,
        isLoadingMore: true
      })
    })
    expect(await screen.findAllByTestId('room-row')).toHaveLength(rooms.length)
    expect(screen.queryByTestId('room-list-skeleton')).toBeNull()
    const footer = screen.getByTestId('room-list-more')
    expect(footer.getAttribute('role')).toBe('status')
    expect(footer.textContent).toContain('rooms.loadingMore')
    expect(footer.querySelector('button')).toBeNull()

    // A view too short to scroll: the line in view loads the next rooms
    act(() => {
      observed.forEach(callback => {
        callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver
        )
      })
    })
    expect(mockLoadMore).toHaveBeenCalled()
    globalThis.IntersectionObserver = original
  })

  beforeEach(() => {
    // jsdom has no User Timing: the mark of the time to the room list
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    mockDrawn.length = 0
  })

  it('lets go of the chosen folder when it is pressed again', async () => {
    mockFolders.folders.push({ name: 'Unread', builtin: 'unread' })
    await renderList()
    const unread = screen.getByTestId('room-view-unread')

    fireEvent.click(unread)
    expect(unread.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(unread)
    expect(unread.getAttribute('aria-pressed')).toBe('false')
    expect(
      screen.getByTestId('room-view-all').getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('a pinned channel of a space shows no space name under its name', async () => {
    const space = entry(1, 900)
    space.room = aRoom({ id: '!space', name: 'Projet Alpha', isSpace: true })
    const channel = entry(2, 1000)
    channel.room = aRoom({
      id: '!general',
      name: 'Annonces',
      parentSpaceIds: ['!space']
    })
    channel.tag = 'favourite'
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), copied([space, channel]))
    client.setQueryData(chatKeys.sync('account'), 'ready')
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )

    expect((await screen.findAllByText('Annonces')).length).toBeGreaterThan(0)
    // The space row says its name once; a label under a channel would be a second
    expect(screen.getAllByText('Projet Alpha')).toHaveLength(1)
    expect(screen.queryByTestId('room-row-detail')).toBeNull()
  })

  it('draws again only the two rows a room switch changes', async () => {
    await renderList()

    act(() => {
      mockRoute.go('/rooms/!room5')
    })

    expect([...mockDrawn].sort()).toEqual(['Room 0', 'Room 5'])
  })

  it('draws again only the row of the room a message went to', async () => {
    const client = await renderList()

    act(() => {
      client.setQueryData(
        chatKeys.rooms('account'),
        copied([
          entry(7, 2_000_000),
          ...rooms.filter(({ room }) => room.id !== '!room7')
        ])
      )
    })

    await waitFor(() => {
      expect(screen.getAllByTestId('room-name')[0]?.textContent).toBe('Room 7')
    })
    expect(mockDrawn).toEqual(['Room 7'])
  })

  // Clément, 2026-11-09: « Mark as unread » on a room read shows a dot, no
  // number
  it('draws again the row of a room marked unread, with a dot and no count', async () => {
    const client = await renderList()
    const marked = { unreadCount: 0, mentionCount: 0, isMarkedUnread: true }

    act(() => {
      client.setQueryData(
        chatKeys.rooms('account'),
        copied(
          rooms.map(item =>
            item.room.id === '!room5' ? { ...item, unread: marked } : item
          )
        )
      )
    })

    const dot = await screen.findByRole('img', { name: 'rooms.markedUnread' })
    expect(dot.dataset.testid).toBe('unread-dot')
    expect(dot.textContent).toBe('')
    expect(screen.queryAllByTestId('unread-badge')).toHaveLength(0)
    expect(mockDrawn).toEqual(['Room 5'])
  })
})

// The toasts of the list (D313, D374, D488, D636): a plain message goes
// after the one duration of a toast, and not while the pointer is on it
describe('the toasts of the room list', () => {
  const work = { name: 'Work', include: [], exclude: [] }

  async function renderWithToasts(): Promise<void> {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), copied(rooms))
    client.setQueryData(chatKeys.sync('account'), 'ready')
    renderWithTheme(
      <QueryClientProvider client={client}>
        {withToasts(<RoomList />)}
      </QueryClientProvider>
    )
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  // The time goes by, then what it closed leaves the screen
  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function deleteFolder(): Promise<void> {
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Work' }))
    fireEvent.click(screen.getByTestId('folder-delete'))
    fireEvent.click(screen.getByTestId('confirm'))
    await wait(300)
  }

  beforeEach(() => {
    jest.useFakeTimers()
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    mockFolders.folders.push(work)
  })
  afterEach(() => {
    jest.useRealTimers()
    mockFolders.folders.length = 0
    mockRoute.state = null
  })

  it('a deleted folder says « Folder deleted »', async () => {
    await renderWithToasts()
    await deleteFolder()
    expect(screen.queryByText('folders.deleted')).not.toBe(null)
  })

  it('« Folder deleted » goes after the one duration of a toast without action', async () => {
    await renderWithToasts()
    await deleteFolder()
    await wait(3500)
    expect(screen.queryByText('folders.deleted')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('folders.deleted')).toBe(null)
  })

  it('a toast without action stays while the pointer is on it, and goes once it left', async () => {
    await renderWithToasts()
    await deleteFolder()
    fireEvent.mouseEnter(screen.getByText('folders.deleted'))
    await wait(10_000)
    expect(screen.queryByText('folders.deleted')).not.toBe(null)
    fireEvent.mouseLeave(screen.getByText('folders.deleted'))
    await wait(4500)
    expect(screen.queryByText('folders.deleted')).toBe(null)
  })

  it('a folder just created says « Folder created » on the way back to the list', async () => {
    mockRoute.state = { folderCreated: 'Work' }
    await renderWithToasts()
    expect(screen.queryByText('folders.created')).not.toBe(null)
  })
})
