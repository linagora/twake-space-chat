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
const mockApp = {
  tracking: { trackUiAction: () => undefined },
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

async function renderList(): Promise<void> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), rooms)
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  expect(await screen.findAllByTestId('room-row')).toHaveLength(rooms.length)
}

function scrollTo(top: number): void {
  const list = screen.getByTestId('room-list')
  Object.defineProperty(list, 'scrollTop', { value: top, configurable: true })
  fireEvent.scroll(list)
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
