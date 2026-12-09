/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

/*
 * Need: the notes room of the user (« My notes (you) ») is pinned at the very
 * top of the room list, right after the assistant room if there is one, and is
 * not filed in the section of its kind.
 */

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!x', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: { searchContacts: () => Promise.resolve([]) },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchSyncState: () => Promise.resolve('ready'),
    fetchRoomListProgress: () =>
      Promise.resolve({ shown: 1, total: 1, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account', userId: '@me:x' })
}))
let mockAssistantRoom: string | null = null
jest.mock('./useMyBot', () => ({
  useMyAssistantRoomId: () => mockAssistantRoom
}))
jest.mock('./useFolders', () => ({
  useFolders: () => ({ folders: [], remove: () => Promise.resolve() }),
  folderLabel: () => '',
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
  SidebarHeader: () => null
}))

const entry = (
  id: string,
  name: string,
  lastActivityAt: number,
  extra: Partial<Parameters<typeof aRoom>[0]> = {}
): RoomListEntry => ({
  room: aRoom({ id, name, ...extra }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt,
  lastMessage: null,
  notificationLevel: 'all'
})

function renderList(entries: RoomListEntry[]): void {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), entries)
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
}

const names = (): (string | null)[] =>
  screen.getAllByTestId('room-row').map(row => row.textContent)

describe('RoomList, the notes room', () => {
  beforeEach(() => {
    mockAssistantRoom = null
  })

  it('shows at the top of the list, though others are more recent', async () => {
    renderList([
      entry('!a', 'Recent talk', 900),
      entry('!b', 'Other talk', 800),
      entry('!notes', 'My notes', 1, { isNotes: true })
    ])

    await screen.findAllByTestId('room-row')

    expect(names()[0]).toContain('My notes')
    expect(names().filter(name => name?.includes('My notes'))).toHaveLength(1)
  })

  it('keeps both notes rooms visible when two devices made one each', async () => {
    renderList([
      entry('!n1', 'Notes first', 1, { isNotes: true }),
      entry('!n2', 'Notes second', 2, { isNotes: true }),
      entry('!a', 'Recent talk', 900)
    ])

    await screen.findAllByTestId('room-row')

    const rows = names()
    expect(rows[0]).toMatch(/Notes (first|second)/)
    expect(rows.filter(name => name?.includes('Notes first'))).toHaveLength(1)
    expect(rows.filter(name => name?.includes('Notes second'))).toHaveLength(1)
  })

  it('comes right after the assistant room', async () => {
    mockAssistantRoom = '!bot'
    renderList([
      entry('!a', 'Recent talk', 900),
      entry('!notes', 'My notes', 1, { isNotes: true }),
      entry('!bot', 'Assistant', 2, { kind: 'direct' })
    ])

    await screen.findAllByTestId('room-row')

    const rows = names()
    expect(rows[0]).toContain('Assistant')
    expect(rows[1]).toContain('My notes')
    expect(rows[2]).toContain('Recent talk')
  })
})
