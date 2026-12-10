/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import type * as ReactModule from 'react'
import { createElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import type * as RoomRowModule from '@/ds/RoomRow/RoomRow'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'
import { itShowsItsBarWhileScrolling } from '@/test/barShownOnScroll'
import { aRoom } from '@/test/builders'
import { longestFadeOrMove, withAncestors } from '@/test/motion'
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
    useNavigate: () => mockNavigate
  }
})
// Where the list sends the user: the last path it navigated to
const mockNavigate = jest.fn()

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
// The room of « My assistant »: none unless a spec gives it
const mockAssistant = { roomId: null as string | null }
jest.mock('./useMyBot', () => ({
  useMyAssistantRoomId: () => mockAssistant.roomId
}))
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
// The drafts saved per room, by the key of the room (its id here)
const mockDrafts = new Map<string, string>()
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: (key: string) => mockDrafts.get(key) ?? '',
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
    mockDrafts.clear()
  })

  // Clément, 2026-11-28: a draft reads « Draft: half written » in its row, the
  // label in the red of errors, the text after it upright.
  it('a room with a saved draft shows its label in red and its text upright', async () => {
    mockDrafts.set('!room3', 'half written')
    await renderList()

    const row = screen
      .getAllByTestId('room-row')
      .find(candidate => candidate.textContent.includes('Room 3'))
    if (!row) throw new Error('no row for Room 3')
    const text = within(row).getByText('half written')
    const styleOf = (
      element: Element,
      property: 'color' | 'fontStyle'
    ): string => {
      for (let at: Element | null = element; at; at = at.parentElement) {
        const value = getComputedStyle(at)[property]
        if (value) return value
      }
      return ''
    }
    expect(styleOf(text, 'fontStyle')).not.toBe('italic')
    // The label: a part of the same line, before the text, in red
    const line = text.parentElement
    if (!line) throw new Error('the draft has no line')
    const label = [...line.children].find(part => part !== text)
    if (!label) throw new Error('the draft has no label of its own')
    expect(label.textContent).not.toBe('')
    expect(styleOf(label, 'color')).toBe('var(--twake-palette-error-main)')
    expect(line.textContent.endsWith('half written')).toBe(true)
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

  // Issue #1446: the address of a link with a broken escape names no room;
  // the list still shows every room
  it('shows its rooms at /rooms/%E0, an address with a broken escape', async () => {
    mockRoute.path = '/rooms/%E0'
    try {
      await renderList()
    } finally {
      mockRoute.path = '/rooms/!room0'
    }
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
    // The chip pressed is kept per tab: none from the test before
    sessionStorage.clear()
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
    // The chip pressed is kept per tab: none from the test before
    sessionStorage.clear()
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

// The menu of a folder (D633): opened by a right click it is just there, as a
// context menu; opened by the « ⋮ » of the chosen chip, a click, it keeps its
// motion. Nothing waits for its exit either way.
describe('the menu of a folder, its motion', () => {
  const work = { name: 'Work', include: [], exclude: [] }

  async function renderList(): Promise<void> {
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
    await screen.findByRole('button', { name: 'Work' })
  }

  const motionOfMenu = (): number =>
    longestFadeOrMove(withAncestors(screen.getByTestId('folder-rename')))

  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    // The chip pressed is kept per tab: none from the test before
    sessionStorage.clear()
    mockFolders.folders.push(work)
    // jsdom lays nothing out: a menu as tall as a real one
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(300)
  })
  afterEach(() => {
    mockFolders.folders.length = 0
    jest.restoreAllMocks()
  })

  it('opens at once at a right click on the folder', async () => {
    await renderList()

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Work' }))

    expect(motionOfMenu()).toBe(0)
  })

  it('keeps its motion when opened by the « ⋮ » of the chosen folder', async () => {
    await renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Work' }))

    fireEvent.click(await screen.findByTestId('room-view-menu'))

    expect(motionOfMenu()).toBeGreaterThan(0)
  })
})

// Clément, 2026-11-21: « a space behaves like any conversation »: it sinks
// when nothing new happens in its channels, and a message in one of them
// lifts the whole space, its channels under it (D190). Its row says when
// that message was sent, never an older time of its own.
describe('a space in the room list, by its most recent room', () => {
  const MINUTE = 60_000
  const DAY = 24 * 60 * MINUTE
  const now = Date.now()
  let nextIndex = 100

  const listed = (
    name: string,
    sentAt: number,
    room: Partial<RoomListEntry['room']> = {}
  ): RoomListEntry => {
    nextIndex += 1
    return {
      ...entry(nextIndex, sentAt),
      room: aRoom({ id: `!${name}`, name, ...room })
    }
  }
  const aSpace = (
    name: string,
    sentAt: number,
    parentSpaceIds: string[] = []
  ): RoomListEntry => listed(name, sentAt, { isSpace: true, parentSpaceIds })
  const aChannel = (
    name: string,
    sentAt: number,
    space: string
  ): RoomListEntry => listed(name, sentAt, { parentSpaceIds: [`!${space}`] })

  /** As `fetchRoomList` hands the rooms to the list: the last to move first. */
  const fetched = (entries: RoomListEntry[]): RoomListEntry[] =>
    copied(entries).sort((a, b) => b.lastActivityAt - a.lastActivityAt)

  async function renderRooms(entries: RoomListEntry[]): Promise<QueryClient> {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), fetched(entries))
    client.setQueryData(chatKeys.sync('account'), 'ready')
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )
    await screen.findAllByTestId('room-name')
    return client
  }

  /** The names of the rows, from the top of the list down. */
  const namesShown = (): (string | null)[] =>
    screen.getAllByTestId('room-name').map(name => name.textContent)

  beforeEach(() => {
    // jsdom has no User Timing: the mark of the time to the room list
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    // The chip pressed is kept per tab: none from the test before
    sessionStorage.clear()
  })
  afterEach(() => {
    localStorage.clear()
  })

  describe('by category', () => {
    afterEach(() => {
      mockDisplay.roomOrder = 'recent'
    })

    it('an unread channel of a space shows in « New messages », and under its space too', async () => {
      mockDisplay.roomOrder = 'sections'
      await renderRooms([
        aSpace('Projet', now - 6 * DAY),
        {
          ...aChannel('Dev', now - MINUTE, 'Projet'),
          unread: { unreadCount: 2, mentionCount: 0 }
        },
        aChannel('Annonces', now - 3 * DAY, 'Projet')
      ])

      const names = namesShown()
      expect(names[0]).toBe('Dev')
      expect(names.slice(1)).toEqual(
        expect.arrayContaining(['Projet', 'Dev', 'Annonces'])
      )
    })

    it('keeps it in « New messages » once its space comes into the list', async () => {
      mockDisplay.roomOrder = 'sections'
      const dev = {
        ...aChannel('Dev', now - MINUTE, 'Projet'),
        unread: { unreadCount: 2, mentionCount: 0 }
      }
      const client = await renderRooms([dev])
      expect(namesShown()).toEqual(['Dev'])

      act(() => {
        client.setQueryData(
          chatKeys.rooms('account'),
          fetched([aSpace('Projet', now - 6 * DAY), dev])
        )
      })

      await waitFor(() => {
        expect(namesShown()).toEqual(['Dev', 'Projet', 'Dev'])
      })
    })

    it('leaves « New messages » once read: one row, under its space', async () => {
      mockDisplay.roomOrder = 'sections'
      await renderRooms([
        aSpace('Projet', now - 6 * DAY),
        aChannel('Dev', now - MINUTE, 'Projet')
      ])

      expect(namesShown()).toEqual(['Projet', 'Dev'])
    })
  })

  describe('its place', () => {
    it('sits with its channels above an older room and under a more recent one', async () => {
      await renderRooms([
        aSpace('Projet', now - 6 * DAY),
        aChannel('Annonces', now - 3 * DAY, 'Projet'),
        aChannel('Dev', now - 10 * MINUTE, 'Projet'),
        listed('Alice', now - MINUTE),
        listed('Bob', now - 2 * DAY)
      ])

      const names = namesShown()
      expect(names).toHaveLength(5)
      expect(names.slice(0, 2)).toEqual(['Alice', 'Projet'])
      expect(names.slice(2, 4).sort()).toEqual(['Annonces', 'Dev'])
      expect(names[4]).toBe('Bob')
    })

    it('a recent message in a channel of a sub-space lifts the top space', async () => {
      await renderRooms([
        aSpace('Projet', now - 6 * DAY),
        aSpace('Equipe', now - 5 * DAY, ['!Projet']),
        aChannel('Dev', now - 10 * MINUTE, 'Equipe'),
        listed('Alice', now - MINUTE),
        listed('Bob', now - 2 * DAY)
      ])

      expect(namesShown()).toEqual(['Alice', 'Projet', 'Equipe', 'Dev', 'Bob'])
    })

    it('sinks under a room while its channels are older, and rises as a block when a message arrives in one', async () => {
      const space = aSpace('Projet', now - 6 * DAY)
      const channel = aChannel('Dev', now - 3 * DAY, 'Projet')
      const bob = listed('Bob', now - 2 * DAY)
      const client = await renderRooms([space, channel, bob])
      expect(namesShown()).toEqual(['Bob', 'Projet', 'Dev'])

      act(() => {
        client.setQueryData(
          chatKeys.rooms('account'),
          fetched([
            space,
            { ...aChannel('Dev', now, 'Projet'), room: channel.room },
            bob
          ])
        )
      })

      await waitFor(() => {
        expect(namesShown()).toEqual(['Projet', 'Dev', 'Bob'])
      })
    })
  })
})

// The conversation opened from anywhere (the quick switcher, a link, back) is
// selected in the list AND brought into view; a click on a row already on
// screen moves nothing, hence « nearest ».
describe('the room opened, in view in the room list', () => {
  const scrollIntoView = jest.fn()
  const original = Object.getOwnPropertyDescriptor(
    Element.prototype,
    'scrollIntoView'
  )

  const withRooms = (list: RoomListEntry[]): RoomListEntry[] =>
    copied(list).sort((a, b) => b.lastActivityAt - a.lastActivityAt)

  async function renderAt(
    path: string,
    list: RoomListEntry[] = rooms
  ): Promise<QueryClient> {
    mockRoute.path = path
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), withRooms(list))
    client.setQueryData(chatKeys.sync('account'), 'ready')
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )
    await screen.findAllByTestId('room-name')
    return client
  }

  /** What was brought into view in the rows (the filter chips scroll too). */
  const scrolled = (): { element: Element; options: unknown }[] => {
    const list = screen.queryByTestId('room-list')
    return scrollIntoView.mock.calls
      .map((call: unknown[], index: number) => ({
        element: scrollIntoView.mock.contexts[index] as Element,
        options: call[0]
      }))
      .filter(({ element }) => list?.contains(element) ?? false)
  }

  /** Was the row of `name` (or what holds it, or what it holds) scrolled to? */
  const wasScrolledTo = (name: string): boolean => {
    const row = screen
      .getAllByTestId('room-row')
      .find(candidate => candidate.textContent.includes(name))
    if (!row) throw new Error(`no row for ${name}`)
    return scrolled().some(
      ({ element }) => element.contains(row) || row.contains(element)
    )
  }

  beforeEach(() => {
    scrollIntoView.mockReset()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView
    })
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    sessionStorage.clear()
    localStorage.clear()
  })
  afterEach(() => {
    mockDisplay.roomOrder = 'recent'
    localStorage.clear()
    if (original) {
      Object.defineProperty(Element.prototype, 'scrollIntoView', original)
    } else {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
    mockRoute.path = '/rooms/!room0'
  })

  it('scrolls to the row of the room opened after a navigation, as little as possible', async () => {
    await renderAt('/rooms/!room0')
    scrollIntoView.mockClear()

    act(() => {
      mockRoute.go('/rooms/!room12')
    })

    await waitFor(() => {
      expect(wasScrolledTo('Room 12')).toBe(true)
    })
    expect(
      document.querySelector('[aria-current="page"]')?.textContent
    ).toContain('Room 12')
    for (const { options } of scrolled()) {
      expect(options).toMatchObject({ block: 'nearest' })
    }
  })

  it('scrolls to the room already open when the page loads', async () => {
    await renderAt('/rooms/!room15')

    await waitFor(() => {
      expect(wasScrolledTo('Room 15')).toBe(true)
    })
  })

  it('scrolls to a room whose row is not there yet, once it comes in', async () => {
    const client = await renderAt('/rooms/!late')
    expect(scrolled()).toEqual([])

    act(() => {
      client.setQueryData(
        chatKeys.rooms('account'),
        withRooms([
          ...rooms,
          {
            ...entry(99, 1),
            room: aRoom({ id: '!late', name: 'Late Room' })
          }
        ])
      )
    })

    await waitFor(() => {
      expect(wasScrolledTo('Late Room')).toBe(true)
    })
  })

  it('scrolls once for a navigation, not again when the list changes', async () => {
    const client = await renderAt('/rooms/!room12')
    await waitFor(() => {
      expect(wasScrolledTo('Room 12')).toBe(true)
    })
    scrollIntoView.mockClear()

    // A new message lifts Room 5 to the top; Room 12 is still the one open
    act(() => {
      client.setQueryData(
        chatKeys.rooms('account'),
        withRooms(
          rooms.map(item =>
            item.room.id === '!room5'
              ? { ...item, lastActivityAt: 2_000_000 }
              : item
          )
        )
      )
    })
    await waitFor(() => {
      expect(screen.getAllByTestId('room-name')[0]?.textContent).toBe('Room 5')
    })

    expect(scrolled()).toEqual([])
  })

  it('scrolls to the space of a room inside a folded space, and leaves it folded', async () => {
    localStorage.setItem(
      'twake-chat.folded-spaces:account',
      JSON.stringify(['!space'])
    )
    const space: RoomListEntry = {
      ...entry(200, 500_000),
      room: aRoom({ id: '!space', name: 'Folded Space', isSpace: true })
    }
    const channel: RoomListEntry = {
      ...entry(201, 500_000),
      room: aRoom({
        id: '!channel',
        name: 'Hidden Channel',
        parentSpaceIds: ['!space']
      })
    }
    await renderAt('/rooms/!channel', [...rooms, space, channel])
    expect(screen.queryByText('Hidden Channel')).toBeNull()

    await waitFor(() => {
      expect(wasScrolledTo('Folded Space')).toBe(true)
    })
    expect(screen.queryByText('Hidden Channel')).toBeNull()
    expect(localStorage.getItem('twake-chat.folded-spaces:account')).toBe(
      JSON.stringify(['!space'])
    )
  })

  describe('a room the chosen chip hides', () => {
    const direct: RoomListEntry = {
      // The most recent of the list: it is the first the chip shows
      ...entry(300, 3_000_000),
      room: aRoom({ id: '!dm', name: 'Dana', kind: 'direct' })
    }
    const group: RoomListEntry = {
      ...entry(301, 500_000),
      room: aRoom({ id: '!group', name: 'Team Group' })
    }
    const pressed = (view: string): string | null =>
      screen.getByTestId(`room-view-${view}`).getAttribute('aria-pressed')

    beforeEach(() => {
      mockFolders.folders.push({ name: 'Directs', builtin: 'directs' })
    })
    afterEach(() => {
      mockFolders.folders.length = 0
    })

    it('goes back to « All » when a navigation opens a room the chip hides, and shows its row, scrolled to', async () => {
      // The first room of the list that is not the one opened (« Dana »)
      // is shown by the chip: only the room opened decides.
      await renderAt('/rooms/!dm', [direct, group, ...rooms])
      fireEvent.click(screen.getByTestId('room-view-directs'))
      expect(pressed('directs')).toBe('true')
      expect(screen.queryByText('Team Group')).toBeNull()
      scrollIntoView.mockClear()

      act(() => {
        mockRoute.go('/rooms/!group')
      })

      await waitFor(() => {
        expect(pressed('all')).toBe('true')
      })
      expect(pressed('directs')).toBe('false')
      await waitFor(() => {
        expect(
          document.querySelector('[aria-current="page"]')?.textContent
        ).toContain('Team Group')
      })
      await waitFor(() => {
        expect(wasScrolledTo('Team Group')).toBe(true)
      })
    })

    it('goes back to « All » for a room that comes in after the navigation, when the chip hides it', async () => {
      const client = await renderAt('/rooms/!late', [...rooms, direct])
      fireEvent.click(screen.getByTestId('room-view-directs'))
      expect(pressed('directs')).toBe('true')

      act(() => {
        client.setQueryData(
          chatKeys.rooms('account'),
          withRooms([
            ...rooms,
            direct,
            { ...entry(99, 1), room: aRoom({ id: '!late', name: 'Late Room' }) }
          ])
        )
      })

      await waitFor(() => {
        expect(pressed('all')).toBe('true')
      })
      await waitFor(() => {
        expect(wasScrolledTo('Late Room')).toBe(true)
      })
    })

    it('keeps the chip the user chooses when the room opened sat in a folded section, its row not drawn', async () => {
      mockDisplay.roomOrder = 'sections'
      localStorage.setItem(
        'twake-chat.folded-sections:account',
        JSON.stringify(['channels'])
      )
      await renderAt('/rooms/!group', [...rooms, direct, group])
      expect(screen.queryByText('Team Group')).toBeNull()
      expect(pressed('all')).toBe('true')

      fireEvent.click(screen.getByTestId('room-view-directs'))

      expect(pressed('directs')).toBe('true')
      // Settled: the chip did not give way after the effects ran
      await act(async () => {
        await Promise.resolve()
      })
      expect(pressed('directs')).toBe('true')
      expect(pressed('all')).toBe('false')
    })

    it('keeps the chip the user chooses, even when it hides the open room', async () => {
      await renderAt('/rooms/!group', [...rooms, direct, group])
      expect(pressed('all')).toBe('true')

      fireEvent.click(screen.getByTestId('room-view-directs'))

      expect(pressed('directs')).toBe('true')
      expect(screen.queryByText('Team Group')).toBeNull()
      expect(screen.getByText('Dana')).toBeTruthy()
    })

    it('leaves the chip alone when it shows the room opened', async () => {
      await renderAt('/rooms/!room0', [...rooms, direct, group])
      fireEvent.click(screen.getByTestId('room-view-directs'))

      act(() => {
        mockRoute.go('/rooms/!dm')
      })

      await waitFor(() => {
        expect(
          document.querySelector('[aria-current="page"]')?.textContent
        ).toContain('Dana')
      })
      expect(pressed('directs')).toBe('true')
    })
  })

  describe('the room of « My assistant »', () => {
    afterEach(() => {
      mockAssistant.roomId = null
      mockFolders.folders.length = 0
    })

    it('keeps a chip that hides it, since its row is drawn at the top whatever the chip', async () => {
      mockAssistant.roomId = '!assistant'
      const assistant: RoomListEntry = {
        ...entry(400, 700_000),
        room: aRoom({ id: '!assistant', name: 'My assistant', kind: 'direct' })
      }
      mockFolders.folders.push({ name: 'Favourites', builtin: 'favourites' })
      await renderAt('/rooms/!room0', [...rooms, assistant])
      fireEvent.click(screen.getByTestId('room-view-favourites'))
      expect(
        screen.getByTestId('room-view-favourites').getAttribute('aria-pressed')
      ).toBe('true')

      act(() => {
        mockRoute.go('/rooms/!assistant')
      })

      await waitFor(() => {
        expect(
          document.querySelector('[aria-current="page"]')?.textContent
        ).toContain('My assistant')
      })
      expect(
        screen.getByTestId('room-view-favourites').getAttribute('aria-pressed')
      ).toBe('true')
      expect(
        screen.getByTestId('room-view-all').getAttribute('aria-pressed')
      ).toBe('false')
    })
  })

  it('does not fail where the browser cannot scroll an element into view', async () => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')

    await renderAt('/rooms/!room3')

    expect(screen.getAllByTestId('room-row')).toHaveLength(rooms.length)
  })
})
