/** @jest-environment jsdom */
// #1244: a Matrix id typed in full in the search of the chat list offers that
// person under the rooms, even when the directory does not know her.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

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
  // The directory of ToM knows nobody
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
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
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
  SidebarHeader: ({
    search
  }: {
    search: {
      value: string
      onChange: React.ChangeEventHandler<HTMLInputElement>
    }
  }) => (
    <input
      data-testid="room-list-search"
      value={search.value}
      onChange={search.onChange}
    />
  )
}))

function search(text: string): void {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), [])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  fireEvent.change(screen.getByTestId('room-list-search'), {
    target: { value: text }
  })
}

describe('RoomList, a Matrix id typed in full (#1244)', () => {
  it('offers that person under the rooms', async () => {
    search('@zoe.martin:other.example.org')

    expect(await screen.findAllByTestId('contact-row')).toHaveLength(1)
    expect(screen.getByText('@zoe.martin:other.example.org')).toBeTruthy()
  })

  it('offers nobody for an id that is not complete', () => {
    search('@zoe.martin:')

    expect(screen.queryAllByTestId('contact-row')).toHaveLength(0)
  })

  it('shows the localpart as the name, so the id appears once', async () => {
    search('@zoe.martin:other.example.org')

    const row = await screen.findByTestId('contact-row')
    expect(row.textContent).toContain('zoe.martin')
    expect(row.textContent?.match(/@zoe\.martin/g)).toHaveLength(1)
  })

  it('ignores spaces around the id', async () => {
    search('  @zoe.martin:other.example.org  ')

    expect(await screen.findAllByTestId('contact-row')).toHaveLength(1)
    expect(screen.getByText('@zoe.martin:other.example.org')).toBeTruthy()
  })
})
