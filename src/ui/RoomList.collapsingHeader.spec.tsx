/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
import type * as ReactModule from 'react'
import { createElement } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import type * as RoomRowModule from '@/ds/RoomRow/RoomRow'
import { type RoomRowProps } from '@/ds/RoomRow/RoomRow'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS. The
// path is a store: a navigation renders what reads it, as the router does
const mockRoute = {
  path: '/rooms/!room0',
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
    useLocation: () => ({ pathname: usePath(), search: '', state: null }),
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
const mockApp: {
  tracking: unknown
  contacts: { searchContacts: unknown }
  messages: unknown
  pages: { followPage: unknown }
  rooms: Record<string, unknown>
} = {
  tracking: { trackUiAction: () => undefined },
  contacts: { searchContacts: null },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  pages: { followPage: () => Promise.resolve({ ok: true }) },
  rooms: {
    joinRoom: () => Promise.resolve({ ok: true }),
    startDirectChat: () => Promise.resolve({ ok: true, roomId: '!room0' }),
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
  folderLabel: () => '',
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
const mockVoiceToggle: { toggle: () => void; error: string | null } = {
  toggle: () => undefined,
  error: null
}
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => mockNoCalls,
  useToggleVoiceRoom: () => mockVoiceToggle,
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
// Its search field needs the i18n of twake-mui; the rows are under test
// A bare field stands for its search: the typing and the focus are what matter
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: (props: {
    search?: {
      value?: unknown
      onChange?: (event: unknown) => void
    }
  }) =>
    createElement(
      'div',
      null,
      createElement('input', {
        'data-testid': 'room-list-search',
        'aria-label': 'search',
        value:
          typeof props.search?.value === 'string' ? props.search.value : '',
        onChange: props.search?.onChange
      }),
      // The bell, a control of the header that keeps the focus after a touch
      createElement('button', { 'data-testid': 'nav-activity' }, 'bell')
    )
}))

const entry = (index: number): RoomListEntry => ({
  room: aRoom({ id: `!room${String(index)}`, name: `Room ${String(index)}` }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1_000_000 - index,
  lastMessage: {
    kind: 'text',
    text: `Message ${String(index)}`,
    senderName: 'Bob',
    isOwn: false,
    sentAt: 1_000_000 - index,
    tick: null
  },
  notificationLevel: 'all'
})

const rooms = Array.from({ length: 20 }, (_, index) => entry(index))

// Below 769 px every media query of the list matches, above none does
function setNarrow(isNarrow: boolean): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: isNarrow,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })
}

async function renderList(list: RoomListEntry[] = rooms): Promise<void> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), list)
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  expect(await screen.findAllByTestId('room-row')).toHaveLength(list.length)
}

function scrollTo(top: number): void {
  const list = screen.getByTestId('room-list')
  Object.defineProperty(list, 'scrollTop', { value: top, configurable: true })
  fireEvent.scroll(list)
}

// A row of the list, or a failed test when it is not there
function rowAt(index: number): HTMLElement {
  const row = screen.getAllByTestId('room-row').at(index)
  if (!row) throw new Error(`no room row at ${String(index)}`)
  return row
}

const isCollapsed = (): boolean =>
  screen.getByTestId('room-list-header').getAttribute('data-collapsed') ===
  'true'

// Clément, 2026-11-16: on a phone the title, the search and the chips hide
// when the list scrolls down and come back when it scrolls up, as a floating
// sliver of Flutter. Contract: one wrapper, data-testid="room-list-header",
// around the SidebarHeader and the FilterChips, with data-collapsed="true"
// while hidden and "false" otherwise
describe('RoomList, header that folds on a phone', () => {
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    setNarrow(true)
  })

  it('shows the header at the top of the list', async () => {
    await renderList()

    expect(isCollapsed()).toBe(false)
  })

  it('hides the header when the list scrolls down', async () => {
    await renderList()

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
  })

  it('brings the header back when the list scrolls up', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(240)

    expect(isCollapsed()).toBe(false)
  })

  it('keeps the header out of the way while scrolling down further', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(500)

    expect(isCollapsed()).toBe(true)
  })

  it('shows the header again back at the top', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(0)

    expect(isCollapsed()).toBe(false)
  })

  it('does not hide the header while the list is hardly scrolled', async () => {
    await renderList()

    scrollTo(4)

    expect(isCollapsed()).toBe(false)
  })

  it('keeps the header while the search field has the focus (the phone keyboard)', async () => {
    await renderList()
    act(() => {
      screen.getByTestId('room-list-search').focus()
    })

    scrollTo(300)

    expect(isCollapsed()).toBe(false)
  })

  it('folds although a filter chip kept the focus after a touch', async () => {
    await renderList()
    act(() => {
      screen.getByTestId('room-view-all').focus()
    })

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
  })

  it('folds although the bell button kept the focus after a touch', async () => {
    await renderList()
    act(() => {
      screen.getByTestId('nav-activity').focus()
    })

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
  })

  it('keeps the header while a search is active, focus or not', async () => {
    await renderList()
    fireEvent.change(screen.getByTestId('room-list-search'), {
      target: { value: 'room' }
    })

    scrollTo(300)

    expect(isCollapsed()).toBe(false)
  })

  it('folds from a scroll of exactly 5 px down, not from 4 px', async () => {
    await renderList()
    scrollTo(3)
    scrollTo(7)
    expect(isCollapsed()).toBe(false)

    scrollTo(8)

    expect(isCollapsed()).toBe(true)
  })

  it('shows the header again from a scroll of exactly 5 px up, not from 4 px', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(296)
    expect(isCollapsed()).toBe(true)
    scrollTo(295)

    expect(isCollapsed()).toBe(false)
  })

  it('stays folded when the list moves down by a few px while folded', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(304)

    expect(isCollapsed()).toBe(true)
  })

  it('shows the header at exactly 5 px from the top', async () => {
    await renderList()

    scrollTo(5)

    expect(isCollapsed()).toBe(false)
  })

  it('folds the header at 6 px from the top', async () => {
    await renderList()

    scrollTo(6)

    expect(isCollapsed()).toBe(true)
  })

  it('lets the header fold again once the search field loses the focus', async () => {
    await renderList()
    const search = screen.getByTestId('room-list-search')
    act(() => {
      search.focus()
    })
    scrollTo(300)
    expect(isCollapsed()).toBe(false)

    act(() => {
      search.blur()
    })
    scrollTo(400)

    expect(isCollapsed()).toBe(true)
  })

  it('lets the header fold again when the focus goes from the search to a chip', async () => {
    await renderList()
    act(() => {
      screen.getByTestId('room-list-search').focus()
    })
    act(() => {
      screen.getByTestId('room-view-all').focus()
    })

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
  })

  it('never hides the header from 769 px up', async () => {
    setNarrow(false)
    await renderList()

    scrollTo(300)

    expect(isCollapsed()).toBe(false)
  })
})

// The sticky header keeps its place at the top of the list: while scrollTop is
// under its height that place is still on screen, and folding it would leave an
// empty band above the first room
describe('RoomList, header height and the blocks under the chips', () => {
  const HEIGHT = 120
  const realHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetHeight'
  )

  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    mockVoiceToggle.error = null
    setNarrow(true)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.testid === 'room-list-header' ? HEIGHT : 0
      }
    })
  })

  afterEach(() => {
    mockVoiceToggle.error = null
    if (realHeight) {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', realHeight)
    }
  })

  it('keeps the header while the list is scrolled less than its height', async () => {
    await renderList()

    scrollTo(60)
    expect(isCollapsed()).toBe(false)
    scrollTo(119)

    expect(isCollapsed()).toBe(false)
  })

  it('folds the header once the list is scrolled by its height', async () => {
    await renderList()
    scrollTo(119)

    scrollTo(120)

    expect(isCollapsed()).toBe(true)
  })

  it('stays folded when the list scrolls down further', async () => {
    await renderList()
    scrollTo(120)

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
  })

  it('shows the header again on a scroll of 5 px up', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(295)

    expect(isCollapsed()).toBe(false)
  })

  it('shows the header at the top', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(0)

    expect(isCollapsed()).toBe(false)
  })

  it('folds as usual with no block under the chips', async () => {
    await renderList()

    scrollTo(300)

    expect(screen.queryByTestId('room-selection-bar')).toBeNull()
    expect(isCollapsed()).toBe(true)
  })

  it('keeps the selection bar under the chips, inside the header', async () => {
    await renderList()

    fireEvent.click(rowAt(1), { metaKey: true })

    const bar = await screen.findByTestId('room-selection-bar')
    expect(screen.getByTestId('room-list-header').contains(bar)).toBe(true)
  })

  it('does not fold the header while rooms are being selected', async () => {
    await renderList()
    fireEvent.click(rowAt(1), { metaKey: true })
    await screen.findByTestId('room-selection-bar')

    scrollTo(300)

    expect(isCollapsed()).toBe(false)
  })

  it('keeps an error under the chips, inside the header', async () => {
    mockVoiceToggle.error = 'failed'
    await renderList()

    expect(
      screen
        .getByTestId('room-list-header')
        .contains(screen.getByTestId('voice-room-error'))
    ).toBe(true)
  })

  it('does not fold the header while an error is shown', async () => {
    mockVoiceToggle.error = 'failed'
    await renderList()

    scrollTo(300)

    expect(isCollapsed()).toBe(false)
  })
})

// Every message of the list sits in the header, under the chips, and keeps it
// shown: a search typed to reach a row is cleared afterwards, so that the
// message alone holds the header
describe('RoomList, messages that keep the header', () => {
  const publicRoom = (
    access: 'open' | 'approval'
  ): Record<string, unknown> => ({
    roomId: '!public',
    alias: null,
    name: 'Public room',
    topic: null,
    memberCount: 3,
    access,
    kind: 'channel'
  })
  const space = entry(50)
  space.room = aRoom({ id: '!space', name: 'Space', isSpace: true })
  const failed = (): Promise<unknown> =>
    Promise.resolve({ ok: false, error: 'failed' })

  const search = (value: string): void => {
    fireEvent.change(screen.getByTestId('room-list-search'), {
      target: { value }
    })
  }

  const cases: {
    name: string
    testId: string
    list?: RoomListEntry[]
    prepare: () => void
    row: string
    typed: string
  }[] = [
    {
      name: 'a room of the directory that cannot be joined',
      testId: 'directory-join-error',
      prepare: () => {
        mockApp.rooms.fetchPublicRooms = () =>
          Promise.resolve([publicRoom('open')])
        mockApp.rooms.joinRoom = failed
      },
      row: 'directory-row',
      typed: 'public'
    },
    {
      name: 'a request to join a room on approval',
      testId: 'directory-asked',
      prepare: () => {
        mockApp.rooms.fetchPublicRooms = () =>
          Promise.resolve([publicRoom('approval')])
      },
      row: 'directory-row',
      typed: 'public'
    },
    {
      name: 'a contact whose chat cannot be opened',
      testId: 'contact-open-error',
      prepare: () => {
        mockApp.contacts.searchContacts = () =>
          Promise.resolve([
            {
              userId: '@zed:twake.app',
              displayName: 'Zed',
              firstName: null,
              lastName: null,
              emails: [],
              phones: [],
              avatarUrl: null
            }
          ])
        mockApp.rooms.startDirectChat = failed
      },
      row: 'contact-row',
      typed: 'zed'
    },
    {
      name: 'a sub-space that cannot be joined',
      testId: 'subspace-join-error',
      list: [space, ...rooms],
      prepare: () => {
        mockApp.rooms.fetchSpaceChildren = () =>
          Promise.resolve([
            {
              roomId: '!sub',
              name: 'Sub space',
              topic: null,
              avatarUrl: null,
              memberCount: 2,
              isSpace: true,
              isJoined: false,
              isJoinable: true
            }
          ])
        mockApp.rooms.joinRoom = failed
      },
      row: 'joinable-subspace-row',
      typed: ''
    }
  ]

  const original = { ...mockApp.rooms }
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    setNarrow(true)
  })
  afterEach(() => {
    Object.assign(mockApp.rooms, original)
    mockApp.contacts.searchContacts = null
  })

  it.each(cases)(
    'keeps $name inside the header and keeps the header shown',
    async ({ testId, list, prepare, row, typed }) => {
      prepare()
      await renderList(list)
      if (typed) search(typed)
      fireEvent.click(await screen.findByTestId(row))
      const message = await screen.findByTestId(testId)
      if (typed) search('')

      scrollTo(300)

      expect(screen.getByTestId('room-list-header').contains(message)).toBe(
        true
      )
      expect(isCollapsed()).toBe(false)
    }
  )
})

const headerEl = (): HTMLElement => screen.getByTestId('room-list-header')

// Review of 2026-11-16: from 769 px the header is no part of the scrolling
// list, on a phone it is its first child; folded, it is out of reach of the
// keyboard and of screen readers; a fold costs the rows next to nothing
describe('RoomList, where the header sits', () => {
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
  })

  it('on a desktop, sits before the list and not inside it', async () => {
    setNarrow(false)
    await renderList()

    const list = screen.getByTestId('room-list')
    expect(list.contains(headerEl())).toBe(false)
    expect(headerEl().parentElement).toBe(list.parentElement)
    expect(
      headerEl().compareDocumentPosition(list) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('on a desktop, never folds, even after a scroll down', async () => {
    setNarrow(false)
    await renderList()

    scrollTo(300)

    expect(headerEl().getAttribute('data-collapsed')).toBe('false')
  })

  it('on a phone, is the first child of the list', async () => {
    setNarrow(true)
    await renderList()

    const list = screen.getByTestId('room-list')
    expect(list.contains(headerEl())).toBe(true)
    expect(list.firstElementChild).toBe(headerEl())
  })

  it.each([
    ['a desktop', false],
    ['a phone', true]
  ])(
    'on %s, keeps the same search field through a render and a scroll',
    async (_name, narrow) => {
      setNarrow(narrow)
      await renderList()
      const field = screen.getByTestId('room-list-search')
      act(() => {
        field.focus()
      })

      fireEvent.change(field, { target: { value: 'room' } })
      scrollTo(300)
      scrollTo(0)

      expect(screen.getByTestId('room-list-search')).toBe(field)
      expect(document.activeElement).toBe(field)
    }
  )

  it('on a phone, keeps the same search field when the header folds and unfolds', async () => {
    setNarrow(true)
    await renderList()
    const field = screen.getByTestId('room-list-search')

    scrollTo(300)
    expect(isCollapsed()).toBe(true)
    scrollTo(200)

    expect(isCollapsed()).toBe(false)
    expect(screen.getByTestId('room-list-search')).toBe(field)
  })
})

describe('RoomList, a folded header is out of reach', () => {
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    setNarrow(true)
  })

  it('is inert and hidden from screen readers once folded', async () => {
    await renderList()

    scrollTo(300)

    expect(headerEl().hasAttribute('inert')).toBe(true)
    expect(headerEl().getAttribute('aria-hidden')).toBe('true')
  })

  it('is neither inert nor hidden from screen readers while shown', async () => {
    await renderList()

    expect(headerEl().hasAttribute('inert')).toBe(false)
    expect(headerEl().hasAttribute('aria-hidden')).toBe(false)
  })

  it('is reachable again when it comes back', async () => {
    await renderList()
    scrollTo(300)

    scrollTo(200)

    expect(headerEl().hasAttribute('inert')).toBe(false)
    expect(headerEl().hasAttribute('aria-hidden')).toBe(false)
  })
})

describe('RoomList, the cost of a fold', () => {
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    setNarrow(true)
  })

  it('draws each row at most once more for one fold', async () => {
    await renderList()
    mockDrawn.length = 0

    scrollTo(300)

    expect(isCollapsed()).toBe(true)
    const perRow = new Map<string, number>()
    for (const name of mockDrawn) perRow.set(name, (perRow.get(name) ?? 0) + 1)
    const worst = Math.max(0, ...perRow.values())
    expect(worst).toBeLessThanOrEqual(1)
  })
})

// Need of 2026-12-03 (Emil audit, gestures): on iOS the list rubber-bands at
// its end. Dragged past the bottom, scrollTop goes over its maximum, then
// the list springs back to it: scrollTop falls, as for a finger that goes
// up, and the header came back at the foot of the list. Only a real scroll
// up, away from the end, brings it back.
describe('RoomList, the rebound at the bottom of the list', () => {
  const HEIGHT = 1000
  const VIEW = 600
  const MAX = HEIGHT - VIEW

  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    mockRoute.path = '/rooms/!room0'
    setNarrow(true)
  })

  async function renderAtTheEnd(): Promise<void> {
    await renderList()
    const list = screen.getByTestId('room-list')
    Object.defineProperty(list, 'scrollHeight', { value: HEIGHT })
    Object.defineProperty(list, 'clientHeight', { value: VIEW })
    scrollTo(300)
    scrollTo(MAX)
    expect(isCollapsed()).toBe(true)
  }

  it('keeps the header folded while the list springs back to its end', async () => {
    await renderAtTheEnd()

    // The finger drags past the end, lets go, the list returns to the end
    for (const top of [MAX + 20, MAX + 45, MAX + 30, MAX + 12, MAX]) {
      scrollTo(top)
      expect(isCollapsed()).toBe(true)
    }
  })

  it('keeps it folded through a second rebound in a row', async () => {
    await renderAtTheEnd()

    for (const top of [MAX + 40, MAX + 10, MAX, MAX + 30, MAX + 8, MAX]) {
      scrollTo(top)
    }

    expect(isCollapsed()).toBe(true)
  })

  it('brings it back on a real scroll up, after a rebound too', async () => {
    await renderAtTheEnd()
    for (const top of [MAX + 40, MAX + 10, MAX]) scrollTo(top)

    scrollTo(MAX - 60)

    expect(isCollapsed()).toBe(false)
  })

  it('brings it back on a real scroll up from the end, with no rebound', async () => {
    await renderAtTheEnd()

    scrollTo(MAX - 100)

    expect(isCollapsed()).toBe(false)
  })
})
