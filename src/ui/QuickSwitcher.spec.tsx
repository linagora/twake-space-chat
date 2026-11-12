/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Contact } from '@/domain/contact'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!other', search: '', state: null }),
  useNavigate: () => mockNavigate
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchPublicRooms: () => Promise.resolve([]),
    startDirectChat: jest.fn(() =>
      Promise.resolve({ ok: true as const, roomId: '!new' })
    )
  },
  contacts: {
    fetchAddressBook: null,
    searchContacts: jest.fn((): Promise<Contact[]> => Promise.resolve([]))
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))

const entry: RoomListEntry = {
  room: aRoom({ id: '!general', name: 'General' }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
}

describe('QuickSwitcher', () => {
  it('opens a room picked with the keyboard to write in it (D509)', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), [entry])
    renderWithTheme(
      <QueryClientProvider client={client}>
        <QuickSwitcher />
      </QueryClientProvider>
    )

    act(() => {
      fireEvent.keyDown(document, { key: 'k', metaKey: true })
    })
    await screen.findByTestId('switcher-option')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })

    // ChatPane reads it: the caret goes to the message field, not the title
    await act(() => Promise.resolve())
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!general', {
      state: { compose: true }
    })
  })

  it('finds people by their name: their direct room, else them (D515)', async () => {
    const person = (userId: string, displayName: string): Contact => ({
      userId,
      displayName,
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: null
    })
    mockApp.rooms.startDirectChat.mockResolvedValue({
      ok: true,
      roomId: '!new'
    })
    mockApp.contacts.searchContacts.mockResolvedValue([
      person('@qvalmori:x', 'Quentin Valmori'),
      person('@qbis:x', 'Quentin Bis')
    ])
    const direct: RoomListEntry = {
      ...entry,
      room: aRoom({
        id: '!dm',
        name: 'Qvalmori',
        kind: 'direct',
        directUserId: '@qvalmori:x'
      })
    }
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), [entry, direct])
    renderWithTheme(
      <QueryClientProvider client={client}>
        <QuickSwitcher />
      </QueryClientProvider>
    )
    act(() => {
      fireEvent.keyDown(document, { key: 'k', metaKey: true })
    })
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'quentin' }
    })

    // The direct room of Quentin Valmori, titled by his Matrix name
    expect(
      await screen.findByText('Qvalmori', undefined, { timeout: 2000 })
    ).toBeTruthy()
    // The other one has no direct room: offered among the people
    const people = await screen.findByTestId('switcher-people')
    expect(people.textContent).toContain('Quentin Bis')
    expect(people.textContent).not.toContain('Quentin Valmori')

    const row = people.querySelector('[data-testid="switcher-option"]')
    if (!row) throw new Error('no row')
    fireEvent.click(row)
    await act(() => Promise.resolve())
    expect(mockApp.rooms.startDirectChat).toHaveBeenCalledWith(
      '@qbis:x',
      'pointer'
    )
    expect(mockNavigate).toHaveBeenLastCalledWith('/rooms/!new', {
      state: { compose: true }
    })
  })

  it('reads the address book only once it is opened', async () => {
    const fetchAddressBook = jest.fn((): Promise<Contact[]> =>
      Promise.resolve([])
    )
    const contacts = mockApp.contacts as { fetchAddressBook: unknown }
    contacts.fetchAddressBook = fetchAddressBook
    try {
      renderWithTheme(
        <QueryClientProvider client={new QueryClient()}>
          <QuickSwitcher />
        </QueryClientProvider>
      )
      await act(() => Promise.resolve())
      expect(fetchAddressBook).not.toHaveBeenCalled()

      act(() => {
        fireEvent.keyDown(document, { key: 'k', metaKey: true })
      })
      await act(() => Promise.resolve())
      expect(fetchAddressBook).toHaveBeenCalledTimes(1)
    } finally {
      contacts.fetchAddressBook = null
    }
  })

  describe('Enter and the IME', () => {
    const openSwitcher = async (): Promise<HTMLElement> => {
      mockNavigate.mockClear()
      const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity } }
      })
      client.setQueryData(chatKeys.rooms('account'), [entry])
      renderWithTheme(
        <QueryClientProvider client={client}>
          <QuickSwitcher />
        </QueryClientProvider>
      )
      act(() => {
        fireEvent.keyDown(document, { key: 'k', metaKey: true })
      })
      await screen.findByTestId('switcher-option')
      return screen.getByRole('combobox')
    }

    it('an Enter that confirms a candidate (isComposing) opens nothing', async () => {
      const box = await openSwitcher()
      fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
      await act(() => Promise.resolve())
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('Safari: an Enter that confirms a candidate (keyCode 229, isComposing false) opens nothing', async () => {
      const box = await openSwitcher()
      fireEvent.keyDown(box, {
        key: 'Enter',
        keyCode: 229,
        isComposing: false
      })
      await act(() => Promise.resolve())
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('a plain Enter still opens the chosen room', async () => {
      const box = await openSwitcher()
      fireEvent.keyDown(box, { key: 'Enter' })
      await act(() => Promise.resolve())
      expect(mockNavigate).toHaveBeenCalledTimes(1)
    })
  })
})
