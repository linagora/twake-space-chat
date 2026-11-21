/** @jest-environment jsdom */
// A contact of the search of the chat list whose conversation cannot open
// (PR #1379: the wait for the conversation ends in request_failed). The
// lead, 2026-11-21, point 2a: the failure shows as a toast (an action error
// is a toast, memory errors-as-toast-not-in-dialog), and the contact stays
// there to be pressed again. It reverses the message kept in the header of
// the list (RoomList.collapsingHeader.spec.tsx, case removed there).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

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

function searchZoe(): HTMLElement {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), [])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  const { container } = renderWithTheme(
    <QueryClientProvider client={client}>
      {withToasts(<RoomList />)}
    </QueryClientProvider>
  )
  fireEvent.change(screen.getByTestId('room-list-search'), {
    target: { value: ZOE }
  })
  return container
}

/** The toast that says the failure: its Close, outside the list. */
async function failureToast(list: HTMLElement): Promise<HTMLElement> {
  const close = await screen.findByRole('button', { name: 'common.close' })
  const toast = close.closest<HTMLElement>('[role="alert"]')
  if (!toast) throw new Error('the Close is in no alert')
  expect(list.contains(toast)).toBe(false)
  expect(toast.textContent).not.toBe('')
  return toast
}

describe('RoomList, a contact whose conversation cannot open (PR #1379)', () => {
  it('says so in a toast, not in the list, and the toast can be closed', async () => {
    mockApp.rooms.startDirectChat.mockResolvedValue(FAILED)
    const list = searchZoe()

    fireEvent.click(await screen.findByTestId('contact-row'))
    const toast = await failureToast(list)

    expect(within(list).queryByRole('alert')).toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
    fireEvent.click(within(toast).getByRole('button', { name: 'common.close' }))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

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
