/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import type * as ReactModule from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

// Asked 2026-12-03: the chip chosen in the room list stays chosen when the
// list is mounted again in the same tab (each route draws its own list: `/`,
// a room, Create, Settings...). Per account, per tab, never per device.

// react-router 8 is ES modules only: the path is a store, as in RoomList.spec
const mockRoute = { path: '/', state: null as unknown }
jest.mock('react-router', () => {
  const react = jest.requireActual<typeof ReactModule>('react')
  return {
    useLocation: () => ({
      pathname: mockRoute.path,
      search: '',
      state: mockRoute.state
    }),
    useMatch: () => {
      const found = /^\/rooms\/([^/]+)$/.exec(mockRoute.path)
      return found ? { params: { roomId: found[1] } } : null
    },
    useNavigate: () => react.useCallback(() => undefined, [])
  }
})
let mockAccountKey = 'account'
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string): string => key, lang: 'en' })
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
      Promise.resolve({ shown: 20, total: 20, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: mockAccountKey })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
const mockFolders = {
  folders: [] as unknown[],
  remove: () => Promise.resolve()
}
jest.mock('./useFolders', () => ({
  useFolders: () => mockFolders,
  folderLabel: (folder: { name: string }) => folder.name,
  folderEditPath: () => ''
}))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({
    density: 'comfortable',
    clock: '24h',
    roomOrder: 'recent'
  })
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => new Map(),
  useToggleVoiceRoom: () => ({ toggle: () => undefined, error: null }),
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  // Only its search field: the tests type in it
  SidebarHeader: ({
    search
  }: {
    search?: {
      value?: string
      onChange?: (event: { target: { value: string } }) => void
    }
  }) => (
    <input
      aria-label="search"
      data-testid="room-list-search"
      value={search?.value ?? ''}
      onChange={event => search?.onChange?.(event)}
    />
  )
}))

const entry = (
  id: string,
  name: string,
  unreadCount: number
): RoomListEntry => ({
  room: aRoom({ id, name }),
  unread: { unreadCount, mentionCount: 0 },
  lastActivityAt: 1000,
  lastMessage: {
    kind: 'text',
    text: 'hello',
    senderName: 'Bob',
    isOwn: false,
    sentAt: 1000,
    tick: null
  },
  notificationLevel: 'all'
})
// « Waiting » is unread and in the folder « Work », « Quiet » is neither
const copied = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const entries = [
  { ...entry('!waiting', 'Waiting', 2), folders: ['Work'] },
  entry('!quiet', 'Quiet', 0)
]
const unreadFolder = {
  name: 'Unread',
  builtin: 'unread',
  include: [],
  exclude: []
}
const work = { name: 'Work', include: [], exclude: [] }

/** What a route does: a list is drawn, and it is gone with its route. */
function mountList(): void {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  for (const key of ['account', 'other']) {
    client.setQueryData(
      chatKeys.rooms(key),
      JSON.parse(JSON.stringify(entries))
    )
    client.setQueryData(chatKeys.sync(key), 'ready')
  }
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
}
/** The user goes to another screen, then comes back to the list. */
function leaveAndComeBack(path = '/'): void {
  cleanup()
  mockRoute.path = path
  mountList()
}
const chip = (id: string): HTMLElement => screen.getByTestId(`room-view-${id}`)
const isChosen = (id: string): boolean =>
  chip(id).getAttribute('aria-pressed') === 'true'
const folderChip = (): HTMLElement => screen.getByTestId('room-view-folder')
const shows = (name: string): boolean => screen.queryByText(name) !== null

describe('the chip of the room list when the list is drawn again', () => {
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    sessionStorage.clear()
    localStorage.clear()
    mockRoute.path = '/'
    mockRoute.state = null
    mockAccountKey = 'account'
    mockFolders.folders.push(unreadFolder, work)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    mockFolders.folders.length = 0
  })

  it('« Unread » chosen at / stays chosen once a room is opened', () => {
    mountList()
    fireEvent.click(chip('unread'))
    expect(shows('Quiet')).toBe(false)

    leaveAndComeBack('/rooms/!waiting')

    expect(isChosen('unread')).toBe(true)
    expect(isChosen('all')).toBe(false)
    expect(shows('Waiting')).toBe(true)
    expect(shows('Quiet')).toBe(false)
  })

  it('stays chosen back at /, as a phone does it at each room', () => {
    mountList()
    fireEvent.click(chip('unread'))
    leaveAndComeBack('/rooms/!waiting')
    leaveAndComeBack('/')

    expect(isChosen('unread')).toBe(true)
    expect(shows('Quiet')).toBe(false)
  })

  it('stays chosen after Settings, Contacts or Create', () => {
    mountList()
    fireEvent.click(chip('unread'))
    for (const path of ['/settings', '/contacts', '/new', '/']) {
      leaveAndComeBack(path)
      expect(isChosen('unread')).toBe(true)
    }
  })

  it('a folder of the user stays chosen, with its rooms alone', () => {
    mountList()
    fireEvent.click(folderChip())
    expect(shows('Quiet')).toBe(false)

    leaveAndComeBack('/rooms/!waiting')

    expect(folderChip().getAttribute('aria-pressed')).toBe('true')
    expect(shows('Waiting')).toBe(true)
    expect(shows('Quiet')).toBe(false)
  })

  it('« All » chosen again stays « All »', () => {
    mountList()
    fireEvent.click(chip('unread'))
    fireEvent.click(chip('all'))

    leaveAndComeBack('/rooms/!waiting')

    expect(isChosen('all')).toBe(true)
    expect(shows('Quiet')).toBe(true)
  })

  it('the chosen chip pressed again goes back to « All » and stays there', () => {
    mountList()
    fireEvent.click(chip('unread'))
    fireEvent.click(chip('unread'))

    leaveAndComeBack('/rooms/!waiting')

    expect(isChosen('all')).toBe(true)
    expect(isChosen('unread')).toBe(false)
    expect(shows('Quiet')).toBe(true)
  })

  it('the choice of one account never shows in another', () => {
    mountList()
    fireEvent.click(chip('unread'))

    mockAccountKey = 'other'
    leaveAndComeBack('/')
    expect(isChosen('all')).toBe(true)
    expect(shows('Quiet')).toBe(true)

    mockAccountKey = 'account'
    leaveAndComeBack('/')
    expect(isChosen('unread')).toBe(true)
  })

  it('a new tab starts on « All »', () => {
    mountList()
    fireEvent.click(chip('unread'))

    // A new tab has its own session storage; the local one is shared
    sessionStorage.clear()
    leaveAndComeBack('/')

    expect(isChosen('all')).toBe(true)
  })

  it('a folder that no longer exists reads as « All »', () => {
    mountList()
    fireEvent.click(folderChip())

    mockFolders.folders.length = 0
    mockFolders.folders.push(unreadFolder)
    leaveAndComeBack('/')

    expect(isChosen('all')).toBe(true)
    expect(shows('Quiet')).toBe(true)
  })

  it.each([
    ['garbage', () => '{{not a view'],
    [
      'a storage that throws',
      () => {
        throw new Error('storage unreadable')
      }
    ]
  ])('an unreadable value (%s) reads as « All »', (_name, read) => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(read)
    mountList()

    expect(isChosen('all')).toBe(true)
    expect(shows('Quiet')).toBe(true)
  })

  // D326: the new folder is chosen on the way back, and kept once a room opens
  it('the folder just created is chosen, and still is once a room is opened', () => {
    mockRoute.state = { folderCreated: 'Work' }
    mountList()
    expect(folderChip().getAttribute('aria-pressed')).toBe('true')

    mockRoute.state = null
    leaveAndComeBack('/rooms/!waiting')

    expect(folderChip().getAttribute('aria-pressed')).toBe('true')
    expect(shows('Quiet')).toBe(false)
  })
})

// Seen in the app: « Unread » kept over a reload, the unread rooms still to
// load: the list said « Nothing here » beside « Loading 671 more ».
describe('the room list while rooms are still loading', () => {
  const quiet = entries.filter(e => e.room.id === '!quiet')
  function mountLoading(shown: number, total: number): void {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), copied(quiet))
    client.setQueryData(chatKeys.sync('account'), 'ready')
    client.setQueryData(chatKeys.roomListProgress('account'), {
      shown,
      total,
      isLoadingMore: shown < total
    })
    renderWithTheme(
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    )
  }
  const pageText = (): string => document.body.textContent
  beforeEach(() => {
    performance.getEntriesByName = () => []
    performance.mark = () => ({}) as PerformanceMark
    sessionStorage.clear()
    localStorage.clear()
    mockRoute.path = '/'
    mockRoute.state = null
    mockAccountKey = 'account'
    mockFolders.folders.push(unreadFolder, work)
  })
  afterEach(() => {
    mockFolders.folders.length = 0
  })

  it('says the view is empty nowhere, the loading line alone shows', async () => {
    mountLoading(20, 691)
    fireEvent.click(chip('unread'))

    const footer = await screen.findByTestId('room-list-more')
    expect(footer.textContent).toContain('rooms.loadingMore')
    expect(pageText()).not.toContain('rooms.emptyView')
  })

  it('says the view is empty once everything is loaded', async () => {
    mountLoading(20, 20)
    fireEvent.click(chip('unread'))

    expect((await screen.findAllByText('rooms.emptyView')).length).toBe(2)
    expect(screen.queryByTestId('room-list-more')).toBeNull()
  })

  it('a search that finds nothing says so, rooms to load or not', async () => {
    mountLoading(20, 691)
    fireEvent.change(screen.getByTestId('room-list-search'), {
      target: { value: 'zzzz' }
    })

    expect((await screen.findAllByText('rooms.emptySearch')).length).toBe(2)
    expect(screen.getByTestId('room-list-more')).toBeTruthy()
  })
})
