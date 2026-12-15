/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Contact } from '@/domain/contact'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!x', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))
jest.mock('./StatusEmoji', () => ({ StatusEmoji: () => null }))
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
// Its search field needs the i18n of twake-mui: a bare input stands in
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

const person = (userId: string, displayName: string): Contact => ({
  userId,
  displayName,
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
})

const dm = (
  id: string,
  userId: string,
  isPeerGone: boolean
): RoomListEntry => ({
  room: aRoom({
    id,
    name: userId,
    kind: 'direct',
    directUserId: userId,
    isPeerGone
  }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

function renderSearch(found: Contact[], entries: RoomListEntry[]): void {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), entries)
  client.setQueryData(chatKeys.sync('account'), 'ready')
  client.setQueryData(chatKeys.contacts('account', 'zed'), found)
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
  fireEvent.change(screen.getByTestId('room-list-search'), {
    target: { value: 'zed' }
  })
}

describe('RoomList, the people under the rooms for a search (D673)', () => {
  const ann = person('@zed-ann:x', 'Zed Ann')
  const gone = person('@zed-gone:x', 'Zed Gone')

  it('does not offer a person whose account is gone', async () => {
    renderSearch([ann, gone], [dm('!gone', '@zed-gone:x', true)])

    expect(await screen.findAllByTestId('contact-row')).toHaveLength(1)
    expect(screen.queryByText('@zed-gone:x')).toBeNull()
    expect(screen.getByText('@zed-ann:x')).toBeTruthy()
  })

  it('still offers her when she also has a live direct room (D357)', async () => {
    renderSearch(
      [ann, gone],
      [dm('!gone', '@zed-gone:x', true), dm('!live', '@zed-gone:x', false)]
    )

    expect(await screen.findAllByTestId('contact-row')).toHaveLength(2)
  })
})
