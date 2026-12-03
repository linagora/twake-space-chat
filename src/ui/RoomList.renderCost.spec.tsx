/** @jest-environment jsdom */
// Issue #1359: a press of a chip of the room list (« Direct », « Spaces »,
// « All ») renders every row of the new view, and each row built a new
// Intl.DateTimeFormat and read the storage of the tab for its draft. The
// work of a render must not grow with the rows for these two; the chips must
// still show the right rows.
import { BroadcastChannel as NodeChannel } from 'node:worker_threads'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
import type * as ReactModule from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { draftKey, saveDraft, setDraftAccount, stopDraftSync } from './drafts'
import { chatKeys } from './queries'

// react-router 8 is ES modules only: the path is a store, as in RoomList.spec
const mockRoute = {
  path: '/',
  listeners: new Set<() => void>(),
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
    useMatch: () => null,
    useNavigate: () => () => undefined
  }
})

const mockT = (key: string): string => key
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: mockT, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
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
      Promise.resolve({ shown: 50, total: 50, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
// The chips « Direct » and « Spaces » are built-in folders (D354)
const mockFolders = {
  folders: [
    { name: 'Direct', builtin: 'directs', include: [], exclude: [] },
    { name: 'Spaces', builtin: 'spaces', include: [], exclude: [] }
  ],
  remove: () => Promise.resolve()
}
jest.mock('./useFolders', () => ({
  useFolders: () => mockFolders,
  folderLabel: (folder: { name: string }) => folder.name,
  folderEditPath: () => ''
}))
const mockDisplay = {
  density: 'comfortable',
  clock: '24h',
  roomOrder: 'recent'
}
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => mockDisplay,
  readDisplayPreferences: () => mockDisplay
}))
// The drafts are NOT mocked: their read from the storage is under test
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
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: () => null
}))

const DAY = 86_400_000

/**
 * `count` conversations: a third direct, a third channels of « The space »,
 * the rest groups; their last messages today, this week and last year, so
 * that every shape of the time of a row shows.
 */
function conversations(count: number): RoomListEntry[] {
  const now = Date.now()
  const space: RoomListEntry = {
    room: aRoom({ id: '!space', name: 'The space', isSpace: true }),
    unread: { unreadCount: 0, mentionCount: 0 },
    lastActivityAt: now,
    lastMessage: {
      kind: 'text',
      text: 'Welcome',
      senderName: 'Bob',
      isOwn: false,
      sentAt: now,
      tick: null
    },
    notificationLevel: 'all'
  }
  const ages = [0, 3 * DAY, 400 * DAY]
  const rows = Array.from({ length: count - 1 }, (_, i): RoomListEntry => {
    const sentAt = now - (ages[i % ages.length] ?? 0) - i * 1000
    const room: Partial<Room> =
      i % 3 === 0
        ? { name: `Direct ${String(i)}`, kind: 'direct' }
        : i % 3 === 1
          ? { name: `Channel ${String(i)}`, parentSpaceIds: ['!space'] }
          : { name: `Group ${String(i)}` }
    return {
      room: aRoom({ id: `!room${String(i)}`, ...room }),
      unread: { unreadCount: 0, mentionCount: 0 },
      lastActivityAt: sentAt,
      lastMessage: {
        kind: 'text',
        text: `Message ${String(i)}`,
        senderName: 'Bob',
        isOwn: false,
        sentAt,
        tick: null
      },
      notificationLevel: 'all'
    }
  })
  return [space, ...rows]
}

async function renderList(count: number): Promise<() => void> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), conversations(count))
  client.setQueryData(chatKeys.sync('account'), 'ready')
  const { unmount } = renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  expect(await screen.findByText('Group 2')).toBeTruthy()
  return unmount
}

const chip = (name: string): HTMLElement => screen.getByRole('button', { name })

/** Press « Direct », « Spaces », « All », as the measured journey does. */
function switchChips(): void {
  fireEvent.click(chip('Direct'))
  fireEvent.click(chip('Spaces'))
  fireEvent.click(chip('rooms.viewAll'))
}

beforeEach(() => {
  // The chip pressed is kept per tab: none from the test before
  sessionStorage.clear()
  // jsdom has no User Timing: the mark of the time to the room list
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('the chips of the room list', () => {
  it('« Direct » shows the direct conversations alone', async () => {
    await renderList(12)
    fireEvent.click(chip('Direct'))
    expect(chip('Direct').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Direct 0')).not.toBeNull()
    expect(screen.queryByText('Direct 3')).not.toBeNull()
    expect(screen.queryByText('Group 2')).toBeNull()
    expect(screen.queryByText('The space')).toBeNull()
  })

  it('« Spaces » shows the space and leaves out the groups and directs', async () => {
    await renderList(12)
    fireEvent.click(chip('Spaces'))
    expect(chip('Spaces').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('The space')).not.toBeNull()
    expect(screen.queryByText('Group 2')).toBeNull()
    expect(screen.queryByText('Direct 0')).toBeNull()
  })

  it('« All » after « Spaces » brings every conversation back', async () => {
    await renderList(12)
    fireEvent.click(chip('Spaces'))
    fireEvent.click(chip('rooms.viewAll'))
    expect(chip('rooms.viewAll').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Direct 0')).not.toBeNull()
    expect(screen.queryByText('Group 2')).not.toBeNull()
    expect(screen.queryByText('Group 8')).not.toBeNull()
    expect(screen.queryByText('The space')).not.toBeNull()
  })

  it('a row still shows the time of its last message', async () => {
    await renderList(12)
    const row = screen
      .getAllByTestId('room-row')
      .find(candidate => candidate.textContent.includes('Group 2'))
    // Group 2: 400 days ago, « 28 Jul 25 »-like, never empty
    expect(row?.textContent).toMatch(/\d/)
  })
})

describe('the cost of a render of the room list (#1359)', () => {
  // The formatters of the times are made once per language and clock, not
  // once per row and per render. The small list runs first: a formatter kept
  // for the module is then already there for the large one
  it('makes no more date formatters for 50 rows than for 5', async () => {
    const formatters = jest.spyOn(Intl, 'DateTimeFormat')
    const unmountSmall = await renderList(5)
    switchChips()
    const forFive = formatters.mock.calls.length
    unmountSmall()

    formatters.mockClear()
    await renderList(50)
    switchChips()
    const forFifty = formatters.mock.calls.length

    expect(forFifty).toBeLessThanOrEqual(forFive)
  })

  // The drafts are read from the storage once per change of the drafts, not
  // once per row and per render
  it('reads the storage of the tab as often for 50 rows as for 5', async () => {
    const reads = jest.spyOn(Storage.prototype, 'getItem')
    const unmountSmall = await renderList(5)
    reads.mockClear()
    switchChips()
    const forFive = reads.mock.calls.length
    unmountSmall()

    const unmountLarge = await renderList(50)
    reads.mockClear()
    switchChips()
    const forFifty = reads.mock.calls.length
    unmountLarge()

    expect(forFifty).toBe(forFive)
  })

  it('still shows a saved draft in its row', async () => {
    saveDraft(draftKey('!room2'), 'half written')
    try {
      await renderList(12)
      expect(await screen.findByText('half written')).toBeTruthy()
      fireEvent.click(chip('Spaces'))
      fireEvent.click(chip('rooms.viewAll'))
      expect(screen.queryByText('half written')).not.toBeNull()
    } finally {
      act(() => {
        saveDraft(draftKey('!room2'), '')
      })
    }
  })
})

// Review of #1359: the row reads its draft once per appearance or removal of
// a draft. Another tab that goes on writing in a room not open here changes
// the text of a draft that already shows (#930, D512): the row must show the
// new text, not the one it read first
describe('a draft another tab goes on writing (#930)', () => {
  let other: NodeChannel
  beforeAll(() => {
    // jsdom has none: the one of Node, as the tabs of a browser
    Object.assign(globalThis, { BroadcastChannel: NodeChannel })
    setDraftAccount('@alice:example.org')
    other = new NodeChannel('twake-chat.drafts')
  })
  afterAll(() => {
    other.close()
    stopDraftSync()
  })

  it('shows the new text of the draft in the row of a room not open', async () => {
    saveDraft(draftKey('!room2'), 'half written')
    try {
      await renderList(12)
      expect(await screen.findByText('half written')).toBeTruthy()
      act(() => {
        other.postMessage({
          item: 'twake-chat.draft:@alice:example.org|!room2',
          value: 'fully written now'
        })
      })
      expect(await screen.findByText('fully written now')).toBeTruthy()
      expect(screen.queryByText('half written')).toBeNull()
    } finally {
      act(() => {
        saveDraft(draftKey('!room2'), '')
      })
    }
  })
})
