/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import type * as ReactModule from 'react'
import { createElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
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

  /** The time each row of that name shows; null for a row that shows none. */
  const timesOf = (name: string): (string | null)[] =>
    screen
      .getAllByTestId('room-name')
      .filter(element => element.textContent === name)
      .map(element => {
        // Up to the row: the smallest box that holds this name alone
        let box: HTMLElement = element
        while (
          box.parentElement?.querySelectorAll('[data-testid="room-name"]')
            .length === 1
        )
          box = box.parentElement
        return (
          box.querySelector('[data-testid="room-time"]')?.textContent ?? null
        )
      })
  const timeOf = (name: string): string | null => {
    const times = timesOf(name)
    expect(times).toHaveLength(1)
    return times[0] ?? null
  }

  const fold = async (hidden: string): Promise<void> => {
    fireEvent.click(screen.getByRole('button', { expanded: true }))
    await waitFor(() => {
      expect(screen.queryByText(hidden)).toBeNull()
    })
  }

  beforeEach(() => {
    // jsdom has no User Timing: the mark of the time to the room list
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
  })
  afterEach(() => {
    localStorage.clear()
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

  // Need of 2026-11-25 (Clément): the « + » of a space row opens the Create
  // page of that space (group, feed, space or broadcast in it), no longer
  // the form of a new subspace
  describe('the « + » of its row', () => {
    const rooms = mockApp.rooms as Record<string, unknown>
    beforeEach(() => {
      mockNavigate.mockClear()
      rooms.fetchPermissions = () =>
        Promise.resolve({ ...NO_PERMISSIONS, canAddChildren: true })
    })
    afterEach(() => {
      delete rooms.fetchPermissions
    })

    /** Where the last navigation went: its path and the parent it names. */
    const lastNavigation = (): { path: string; parent: string | null } => {
      const target = (mockNavigate.mock.calls as unknown[][]).at(-1)?.[0]
      if (typeof target !== 'string') throw new Error('no navigation')
      const url = new URL(target, 'http://localhost')
      return { path: url.pathname, parent: url.searchParams.get('parent') }
    }

    it('opens the Create page of that space, beside the open room', async () => {
      await renderRooms([
        aSpace('Projet', now - DAY),
        aChannel('Dev', now - MINUTE, 'Projet')
      ])

      fireEvent.click(await screen.findByTestId('add-to'))

      expect(lastNavigation()).toEqual({
        path: '/rooms/!room0/new',
        parent: '!Projet'
      })
    })

    it('opens the Create page of that space when no room is open', async () => {
      mockRoute.path = '/'
      await renderRooms([aSpace('Projet', now - DAY)])

      fireEvent.click(await screen.findByTestId('add-to'))

      expect(lastNavigation()).toEqual({ path: '/new', parent: '!Projet' })
    })
  })

  describe('the time of its row', () => {
    it('is the time of the most recent message of its channels', async () => {
      await renderRooms([
        aSpace('Projet', now - 4 * DAY),
        aChannel('Annonces', now - 3 * DAY, 'Projet'),
        aChannel('Dev', now - 2 * MINUTE, 'Projet')
      ])

      expect(timeOf('Dev')).not.toBeNull()
      expect(timeOf('Projet')).toBe(timeOf('Dev'))
    })

    it('counts the channels of its sub-spaces', async () => {
      await renderRooms([
        aSpace('Projet', now - 4 * DAY),
        aChannel('Annonces', now - 3 * DAY, 'Projet'),
        aSpace('Equipe', now - 5 * DAY, ['!Projet']),
        aChannel('Dev', now - 2 * MINUTE, 'Equipe')
      ])

      expect(timeOf('Dev')).not.toBeNull()
      expect(timeOf('Projet')).toBe(timeOf('Dev'))
    })

    it('is, on the row of a sub-space, the time of the most recent of its own channels', async () => {
      await renderRooms([
        aSpace('Projet', now - 4 * DAY),
        aSpace('Equipe', now - 5 * DAY, ['!Projet']),
        aChannel('Dev', now - 2 * MINUTE, 'Equipe')
      ])

      expect(timeOf('Dev')).not.toBeNull()
      expect(timeOf('Equipe')).toBe(timeOf('Dev'))
    })

    it('stays that time once the space is folded', async () => {
      await renderRooms([
        aSpace('Projet', now - 4 * DAY),
        aChannel('Dev', now - 2 * MINUTE, 'Projet')
      ])
      const newest = timeOf('Dev')
      expect(newest).not.toBeNull()

      await fold('Dev')

      expect(timeOf('Projet')).toBe(newest)
    })

    it('stays its own when nothing under it is more recent', async () => {
      await renderRooms([
        aSpace('Projet', now - 2 * MINUTE),
        aChannel('Dev', now - 3 * DAY, 'Projet'),
        // A room that moved at the same time as the space: what that time reads
        listed('Alice', now - 2 * MINUTE)
      ])

      expect(timeOf('Alice')).not.toBeNull()
      expect(timeOf('Projet')).toBe(timeOf('Alice'))
      expect(timeOf('Projet')).not.toBe(timeOf('Dev'))
    })

    it('is that time for a pinned space too', async () => {
      await renderRooms([
        { ...aSpace('Projet', now - 4 * DAY), tag: 'favourite' },
        aChannel('Dev', now - 2 * MINUTE, 'Projet'),
        listed('Bob', now - 2 * DAY)
      ])

      const newest = timeOf('Dev')
      expect(newest).not.toBeNull()
      // Wherever the pinned space is drawn, each of its rows says the same
      const shown = timesOf('Projet')
      expect(shown.length).toBeGreaterThan(0)
      for (const time of shown) expect(time).toBe(newest)
    })

    it('moves to the time of a message that arrives in a channel', async () => {
      const space = aSpace('Projet', now - 6 * DAY)
      const channel = aChannel('Dev', now - 3 * DAY, 'Projet')
      // A room that moves at the time of the message to come: what it reads
      const alice = listed('Alice', now)
      const client = await renderRooms([space, channel, alice])
      const arrived = timeOf('Alice')
      expect(arrived).not.toBeNull()
      expect(timeOf('Projet')).not.toBe(arrived)

      act(() => {
        client.setQueryData(
          chatKeys.rooms('account'),
          fetched([
            space,
            { ...aChannel('Dev', now, 'Projet'), room: channel.room },
            alice
          ])
        )
      })

      await waitFor(() => {
        expect(timeOf('Dev')).toBe(arrived)
      })
      expect(timeOf('Projet')).toBe(arrived)
    })

    it('moves to the time of a message that arrives in a channel while it is folded', async () => {
      const space = aSpace('Projet', now - 6 * DAY)
      const channel = aChannel('Dev', now - 3 * DAY, 'Projet')
      const alice = listed('Alice', now)
      const client = await renderRooms([space, channel, alice])
      const arrived = timeOf('Alice')
      expect(arrived).not.toBeNull()
      await fold('Dev')
      const before = timeOf('Projet')

      act(() => {
        client.setQueryData(
          chatKeys.rooms('account'),
          fetched([
            space,
            { ...aChannel('Dev', now, 'Projet'), room: channel.room },
            alice
          ])
        )
      })

      // The block rose over Alice: the list took the message
      await waitFor(() => {
        expect(namesShown()).toEqual(['Projet', 'Alice'])
      })
      expect(before).not.toBe(arrived)
      expect(timeOf('Projet')).toBe(arrived)
    })
  })
})
