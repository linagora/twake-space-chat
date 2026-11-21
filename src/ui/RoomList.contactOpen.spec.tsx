/** @jest-environment jsdom */
// A contact of the search of the chat list whose conversation cannot open
// (PR #1379: the wait for the conversation ends in request_failed) stays
// there to be pressed again. The failure itself shows under the filters of
// the header (D707, RoomList.collapsingHeader.spec.tsx).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type Contact } from '@/domain/contact'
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
  contacts: {
    searchContacts: jest.fn((): Promise<Contact[]> => Promise.resolve([]))
  },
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

function searchZoe(typed = ZOE): void {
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
    target: { value: typed }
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

// Writing to a person may take a few seconds right after the app loads (the
// room index and the candidate rooms load first): the contact pressed shows
// it, and a second press starts no second conversation
describe('RoomList, a contact whose conversation is being opened', () => {
  const person = (userId: string, displayName: string): Contact => ({
    userId,
    displayName,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: null
  })
  type Opened = { ok: true; roomId: string } | { ok: false; error: string }
  let finish: (result: Opened) => void = () => undefined
  // In progress: busy, or disabled, as a screen reader reads it
  const isInProgress = (element: HTMLElement): boolean =>
    element.getAttribute('aria-busy') === 'true' ||
    element.getAttribute('aria-disabled') === 'true'
  const zoe = (): HTMLElement =>
    screen.getByRole('button', { name: /Zoe Martin/ })
  const zack = (): HTMLElement =>
    screen.getByRole('button', { name: /Zack Other/ })

  beforeEach(() => {
    mockNavigate.mockClear()
    mockApp.rooms.startDirectChat.mockReset()
    mockApp.rooms.startDirectChat.mockImplementation(
      () =>
        new Promise<Opened>(resolve => {
          finish = resolve
        })
    )
    mockApp.contacts.searchContacts.mockResolvedValue([
      person(ZOE, 'Zoe Martin'),
      person('@zack:other.example.org', 'Zack Other')
    ])
    searchZoe('zoe')
  })
  afterEach(async () => {
    // Nothing left waiting for the next test
    await act(async () => {
      finish({ ok: true, roomId: '!dm' })
      await Promise.resolve()
    })
    mockApp.contacts.searchContacts.mockResolvedValue([])
  })

  it('the contact pressed shows it is in progress, still named, the others not', async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Zoe Martin/ }))

    await waitFor(() => {
      expect(isInProgress(zoe())).toBe(true)
    })
    // The same row, in place: no spinner instead of the name
    expect(zoe().textContent).toContain(ZOE)
    // Only the row being opened waits (D365)
    expect(isInProgress(zack())).toBe(false)
  })

  it('a second press while in progress starts no second conversation', async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Zoe Martin/ }))
    await waitFor(() => {
      expect(isInProgress(zoe())).toBe(true)
    })
    fireEvent.click(zoe())
    await act(() => Promise.resolve())
    expect(mockApp.rooms.startDirectChat).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish({ ok: true, roomId: '!dm' })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent('!dm')}`
      )
    })
    expect(mockNavigate).toHaveBeenCalledTimes(1)
  })

  // Never a second conversation for one press, even when another contact
  // was pressed in between; that other contact gets their own
  it('pressing A, then B, then A again while A is being opened starts one conversation for each', async () => {
    const pending: ((result: Opened) => void)[] = []
    mockApp.rooms.startDirectChat.mockImplementation(
      () =>
        new Promise<Opened>(resolve => {
          pending.push(resolve)
          finish = result => {
            for (const settle of pending) settle(result)
          }
        })
    )

    fireEvent.click(await screen.findByRole('button', { name: /Zoe Martin/ }))
    await waitFor(() => {
      expect(isInProgress(zoe())).toBe(true)
    })
    fireEvent.click(zack())
    // As the user sees it: B waits too, then A is pressed again
    await waitFor(() => {
      expect(isInProgress(zack())).toBe(true)
    })
    fireEvent.click(zoe())
    await act(() => Promise.resolve())

    expect(mockApp.rooms.startDirectChat.mock.calls).toEqual([
      [ZOE, 'pointer'],
      ['@zack:other.example.org', 'pointer']
    ])
  })

  it('a failure gives the contact back, with the error in place', async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Zoe Martin/ }))
    await waitFor(() => {
      expect(isInProgress(zoe())).toBe(true)
    })

    await act(async () => {
      finish({ ok: false, error: 'request_failed' })
      await Promise.resolve()
    })

    expect(await screen.findByTestId('contact-open-error')).toBeTruthy()
    await waitFor(() => {
      expect(isInProgress(zoe())).toBe(false)
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
