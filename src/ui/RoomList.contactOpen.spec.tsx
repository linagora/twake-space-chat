/** @jest-environment jsdom */
// A contact of the search of the chat list whose conversation cannot open
// (PR #1379: the wait for the conversation ends in request_failed) stays
// there to be pressed again. The failure itself shows under the filters of
// the header (D707, RoomList.collapsingHeader.spec.tsx).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!x', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => mockNavigate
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
    searchAllRooms: () => Promise.resolve(),
    startDirectChat: jest.fn()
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

const ZOE = '@zoe.martin:other.example.org'
const FAILED = { ok: false, error: 'request_failed' }

function searchZoe(): void {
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
    target: { value: ZOE }
  })
}

describe('RoomList, a contact whose conversation cannot open (PR #1379)', () => {
  it('opens the conversation on the next press of the contact', async () => {
    mockApp.rooms.startDirectChat
      .mockResolvedValueOnce(FAILED)
      .mockResolvedValue({ ok: true, roomId: '!dm' })
    searchZoe()

    fireEvent.click(await screen.findByTestId('contact-row'))
    await waitFor(() => {
      expect(mockApp.rooms.startDirectChat).toHaveBeenCalledTimes(1)
    })
    fireEvent.click(await screen.findByTestId('contact-row'))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent('!dm')}`
      )
    })
  })
})
