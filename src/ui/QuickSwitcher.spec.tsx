/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Contact } from '@/domain/contact'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'
import type * as DisplayPreferences from './displayPreferences'
import { chatKeys } from './queries'

const mockNavigate = jest.fn<unknown, [string, unknown?]>()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!other', search: '', state: null }),
  useNavigate: () => mockNavigate
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  messages: {
    searchAllMessages: jest.fn(
      (
        _query: string,
        _roomIds: readonly string[],
        _after?: string
      ): Promise<{
        messages: unknown[]
        isComplete: boolean
        next: string | null
      }> => Promise.resolve({ messages: [], isComplete: true, next: null })
    )
  },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchPublicRooms: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
    startDirectChat: jest.fn(
      (): Promise<
        { ok: true; roomId: string } | { ok: false; error: string }
      > => Promise.resolve({ ok: true as const, roomId: '!new' })
    )
  },
  contacts: {
    fetchAddressBook: null,
    searchContacts: jest.fn((): Promise<Contact[]> => Promise.resolve([]))
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: mockApp,
    accountKey: 'account',
    userId: '@alice:twake.app'
  })
}))
jest.mock('./PersonAvatar', () => ({
  PersonAvatar: ({
    size,
    mxcUrl
  }: {
    size: number
    mxcUrl?: string | null
  }) => (
    <span
      data-testid="avatar"
      data-size={size}
      data-photo={mxcUrl ?? undefined}
    />
  )
}))
jest.mock('@/ds/NameAvatar/NameAvatar', () => ({
  NameAvatar: ({ size }: { size: number }) => (
    <span data-testid="avatar" data-size={size} />
  )
}))
const mockDisplay: Pick<
  DisplayPreferences.DisplayPreferences,
  'density' | 'clock' | 'roomOrder'
> = {
  density: 'comfortable',
  clock: '24h',
  roomOrder: 'recent'
}
jest.mock('./displayPreferences', (): typeof DisplayPreferences => {
  const actual = jest.requireActual<typeof DisplayPreferences>(
    './displayPreferences'
  )
  return {
    ...actual,
    useDisplayPreferences: () => ({
      ...actual.readDisplayPreferences(),
      ...mockDisplay
    })
  }
})

const entry: RoomListEntry = {
  room: aRoom({ id: '!general', name: 'General' }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
}

const page = (
  messages: unknown[],
  next: string | null = null,
  isComplete = true
): { messages: unknown[]; isComplete: boolean; next: string | null } => ({
  messages,
  isComplete,
  next
})

// `resetMocks` of the jest config drops the implementations given to `jest.fn`
beforeEach(() => {
  mockApp.messages.searchAllMessages.mockResolvedValue(page([]))
  mockApp.rooms.fetchPublicRooms.mockResolvedValue([])
  mockApp.rooms.startDirectChat.mockResolvedValue({ ok: true, roomId: '!new' })
  mockApp.contacts.searchContacts.mockResolvedValue([])
})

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
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
    })
    await screen.findByTestId('switcher-option')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })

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
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
    })
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'quentin' }
    })

    expect(
      await screen.findByText('Qvalmori', undefined, { timeout: 2000 })
    ).toBeTruthy()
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
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      await act(() => Promise.resolve())
      expect(fetchAddressBook).toHaveBeenCalledTimes(1)
    } finally {
      contacts.fetchAddressBook = null
    }
  })

  describe('density of the display settings', () => {
    const person: Contact = {
      userId: '@zed:x',
      displayName: 'Zed Person',
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: null
    }
    const open = async (
      query: string,
      testId: string
    ): Promise<HTMLElement> => {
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
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      if (query)
        fireEvent.change(screen.getByRole('combobox'), {
          target: { value: query }
        })
      return screen.findByTestId(testId, undefined, { timeout: 2000 })
    }
    const sizes = (section: HTMLElement): string[] =>
      Array.from(section.querySelectorAll('[data-testid="avatar"]')).map(
        avatar => avatar.getAttribute('data-size') ?? ''
      )

    beforeEach(() => {
      mockApp.contacts.searchContacts.mockResolvedValue([person])
      mockApp.rooms.fetchPublicRooms.mockResolvedValue([
        {
          roomId: '!pub',
          alias: null,
          name: 'Zed Public',
          topic: null,
          memberCount: 3,
          access: 'open',
          kind: 'channel'
        }
      ])
      mockApp.messages.searchAllMessages.mockResolvedValue(
        page([
          {
            messageId: '$m',
            roomId: '!general',
            sentAt: 1,
            senderName: 'Zed',
            text: 'zed said it'
          }
        ])
      )
    })
    afterEach(() => {
      mockDisplay.density = 'comfortable'
      mockApp.contacts.searchContacts.mockResolvedValue([])
      mockApp.rooms.fetchPublicRooms.mockResolvedValue([])
      mockApp.messages.searchAllMessages.mockResolvedValue(page([]))
    })

    it.each([
      ['rooms', 'switcher-rooms', 'gen'],
      ['people', 'switcher-people', 'zed'],
      ['the directory', 'switcher-directory', 'zed'],
      ['messages', 'switcher-messages', 'zed']
    ])(
      'compact: the rows of %s are dense, 32 px avatars',
      async (_n, id, q) => {
        mockDisplay.density = 'compact'
        const section = await open(q, id)
        expect(sizes(section)).toEqual(['32'])
      }
    )

    it.each([
      ['rooms', 'switcher-rooms', 'gen'],
      ['people', 'switcher-people', 'zed'],
      ['the directory', 'switcher-directory', 'zed'],
      ['messages', 'switcher-messages', 'zed']
    ])('comfortable: the rows of %s keep 48 px avatars', async (_n, id, q) => {
      const section = await open(q, id)
      expect(sizes(section)).toEqual(['48'])
    })
  })

  describe('the photo of the room, as in the room list', () => {
    const photo = 'mxc://twake.app/photo'
    const open = async (
      rooms: RoomListEntry[],
      query: string,
      testId: string
    ): Promise<HTMLElement> => {
      const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity } }
      })
      client.setQueryData(chatKeys.rooms('account'), rooms)
      renderWithTheme(
        <QueryClientProvider client={client}>
          <QuickSwitcher />
        </QueryClientProvider>
      )
      act(() => {
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      fireEvent.change(screen.getByRole('combobox'), {
        target: { value: query }
      })
      return screen.findByTestId(testId, undefined, { timeout: 2000 })
    }
    const photos = (section: HTMLElement): (string | null)[] =>
      Array.from(section.querySelectorAll('[data-testid="avatar"]')).map(a =>
        a.getAttribute('data-photo')
      )
    afterEach(() => {
      mockApp.messages.searchAllMessages.mockResolvedValue(page([]))
    })

    it('a group room that has a photo shows it, not its initials', async () => {
      const section = await open(
        [
          {
            ...entry,
            room: aRoom({ id: '!g', name: 'Garden', avatarUrl: photo })
          }
        ],
        'garden',
        'switcher-rooms'
      )
      expect(photos(section)).toEqual([photo])
    })

    it('a direct room shows the photo of the person', async () => {
      const section = await open(
        [
          {
            ...entry,
            room: aRoom({
              id: '!dm',
              name: 'Qvalmori',
              kind: 'direct',
              directUserId: '@qvalmori:x',
              avatarUrl: photo
            })
          }
        ],
        'qvalmori',
        'switcher-rooms'
      )
      expect(photos(section)).toEqual([photo])
    })

    it('a message found in a room that has a photo shows that photo', async () => {
      mockApp.messages.searchAllMessages.mockResolvedValue(
        page([
          {
            messageId: '$m',
            roomId: '!g',
            sentAt: 1,
            senderName: 'Zed',
            text: 'tulips said Zed'
          }
        ])
      )
      const section = await open(
        [
          {
            ...entry,
            room: aRoom({ id: '!g', name: 'Garden', avatarUrl: photo })
          }
        ],
        'tulips',
        'switcher-messages'
      )
      expect(photos(section)).toEqual([photo])
    })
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
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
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

  describe('joining a room of another server by its address', () => {
    async function typeInSwitcher(text: string): Promise<void> {
      mockNavigate.mockClear()
      renderWithTheme(
        <QueryClientProvider client={new QueryClient()}>
          <QuickSwitcher />
        </QueryClientProvider>
      )
      act(() => {
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      await act(async () => {
        fireEvent.change(screen.getByRole('combobox'), {
          target: { value: text }
        })
        await new Promise(resolve => setTimeout(resolve, 400))
      })
    }
    const lastPath = (): unknown => mockNavigate.mock.calls.at(-1)?.[0]

    it('offers Join for an alias, and a press opens its preview without any request', async () => {
      mockApp.rooms.fetchPublicRooms.mockClear()
      await typeInSwitcher('#room:other.org')
      fireEvent.click(await screen.findByText(/switcher\.joinAddress/))
      expect(lastPath()).toBe('/rooms/%23room%3Aother.org?via=other.org')
      expect(mockApp.rooms.startDirectChat).not.toHaveBeenCalled()
    })

    it('Enter on the Join row opens the preview of a room id', async () => {
      await typeInSwitcher('!abc:other.org')
      await screen.findByText(/switcher\.joinAddress/)
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      expect(lastPath()).toBe('/rooms/!abc%3Aother.org?via=other.org')
    })

    it('takes the servers of a matrix.to link along', async () => {
      await typeInSwitcher(
        'https://matrix.to/#/%23room:other.org?via=other.org&via=third.org'
      )
      fireEvent.click(await screen.findByText(/switcher\.joinAddress/))
      expect(lastPath()).toBe(
        '/rooms/%23room%3Aother.org?via=other.org&via=third.org'
      )
    })

    it('navigates to a room version 12 id link with its servers', async () => {
      await typeInSwitcher('https://matrix.to/#/!opaqueid?via=matrix.org')
      fireEvent.click(await screen.findByText(/switcher\.joinAddress/))
      expect(lastPath()).toBe('/rooms/!opaqueid?via=matrix.org')
    })

    it('offers no Create beside the address', async () => {
      await typeInSwitcher('#room:other.example')
      await screen.findByText(/switcher\.joinAddress/)
      expect(screen.queryByTestId('switcher-create')).toBeNull()
    })

    it('still offers Create for plain words', async () => {
      await typeInSwitcher('general chat')
      expect(await screen.findByTestId('switcher-create')).toBeTruthy()
    })

    it('titles the address section with its own title, not the directory one', async () => {
      await typeInSwitcher('#room:other.example')
      const section = await screen.findByTestId('switcher-address')
      expect(section.textContent).toContain('switcher.addressSection')
      expect(section.textContent).not.toContain('switcher.directory')
    })

    it.each([
      ['a room of the own server', '#room:twake.app'],
      ['a message link', 'https://matrix.to/#/!abc:other.org/$e:other.org'],
      ['a user link', 'https://matrix.to/#/@bob:other.org'],
      ['plain words', 'general chat'],
      ['a malformed address', '#room']
    ])('offers no Join for %s', async (_name, text) => {
      await typeInSwitcher(text)
      expect(screen.queryByText(/switcher\.joinAddress/)).toBeNull()
    })
  })

  describe('a person whose conversation is being opened', () => {
    const quentin: Contact = {
      userId: '@qbis:x',
      displayName: 'Quentin Bis',
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: null
    }
    type Opened = { ok: true; roomId: string } | { ok: false; error: string }
    let finish: (result: Opened) => void = () => undefined
    const isInProgress = (element: HTMLElement): boolean =>
      element.getAttribute('aria-busy') === 'true' ||
      element.getAttribute('aria-disabled') === 'true'
    const findQuentin = (): Promise<HTMLElement> =>
      screen.findByRole('option', { name: /Quentin Bis/ }, { timeout: 2000 })

    beforeEach(() => {
      mockNavigate.mockClear()
      mockApp.rooms.startDirectChat.mockReset()
      mockApp.rooms.startDirectChat.mockImplementation(
        () =>
          new Promise<Opened>(resolve => {
            finish = resolve
          })
      )
      mockApp.contacts.searchContacts.mockResolvedValue([quentin])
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
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      fireEvent.change(screen.getByRole('combobox'), {
        target: { value: 'quentin' }
      })
    })
    afterEach(async () => {
      await act(async () => {
        finish({ ok: true, roomId: '!new' })
        await Promise.resolve()
      })
      mockApp.contacts.searchContacts.mockResolvedValue([])
      mockApp.rooms.startDirectChat.mockImplementation(() =>
        Promise.resolve({ ok: true as const, roomId: '!new' })
      )
    })

    it('the chosen person shows it is in progress, still named', async () => {
      fireEvent.click(await findQuentin())

      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(true)
      })
      const option = screen.getByRole('option', { name: /Quentin Bis/ })
      expect(option.textContent).toContain('@qbis:x')
    })

    it('a second press while in progress starts no second conversation', async () => {
      fireEvent.click(await findQuentin())
      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(true)
      })
      fireEvent.click(screen.getByRole('option', { name: /Quentin Bis/ }))
      await act(() => Promise.resolve())
      expect(mockApp.rooms.startDirectChat).toHaveBeenCalledTimes(1)

      await act(async () => {
        finish({ ok: true, roomId: '!new' })
        await Promise.resolve()
      })
      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/rooms/!new', {
          state: { compose: true }
        })
      })
      expect(mockNavigate).toHaveBeenCalledTimes(1)
    })

    it('keyboard only: a second Enter while in progress starts no second conversation', async () => {
      await findQuentin()
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(true)
      })
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      await act(() => Promise.resolve())

      expect(mockApp.rooms.startDirectChat).toHaveBeenCalledTimes(1)
      expect(mockApp.rooms.startDirectChat).toHaveBeenCalledWith(
        '@qbis:x',
        'keyboard'
      )
    })

    it('the switcher closes once the conversation with the person opens', async () => {
      fireEvent.click(await findQuentin())
      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(true)
      })
      expect(screen.getByRole('combobox')).toBeTruthy()

      await act(async () => {
        finish({ ok: true, roomId: '!new' })
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/rooms/!new', {
          state: { compose: true }
        })
      })
      expect(screen.queryByRole('combobox')).toBeNull()
    })

    it('a failure gives the person back, with the error in place', async () => {
      fireEvent.click(await findQuentin())
      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(true)
      })

      await act(async () => {
        finish({ ok: false, error: 'request_failed' })
        await Promise.resolve()
      })

      expect(await screen.findByTestId('switcher-error')).toBeTruthy()
      await waitFor(() => {
        expect(
          isInProgress(screen.getByRole('option', { name: /Quentin Bis/ }))
        ).toBe(false)
      })
      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })

  describe('a person chosen again after another one, both still being opened', () => {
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
    let pending: ((result: Opened) => void)[] = []
    const quentin = (): HTMLElement =>
      screen.getByRole('option', { name: /@qbis:x/ })
    const quinn = (): HTMLElement =>
      screen.getByRole('option', { name: /@qter:x/ })
    const isInProgress = (element: HTMLElement): boolean =>
      element.getAttribute('aria-busy') === 'true' ||
      element.getAttribute('aria-disabled') === 'true'
    const bWaits = (): Promise<void> =>
      waitFor(() => {
        expect(isInProgress(quinn())).toBe(true)
      })
    const moveTo = (option: HTMLElement): void => {
      const field = screen.getByRole('combobox')
      for (let step = 0; step < 10; step++) {
        if (field.getAttribute('aria-activedescendant') === option.id) return
        fireEvent.keyDown(field, { key: 'ArrowDown' })
      }
      throw new Error('option never active')
    }

    beforeEach(async () => {
      pending = []
      mockNavigate.mockClear()
      mockApp.rooms.startDirectChat.mockReset()
      mockApp.rooms.startDirectChat.mockImplementation(
        () =>
          new Promise<Opened>(resolve => {
            pending.push(resolve)
          })
      )
      mockApp.contacts.searchContacts.mockResolvedValue([
        person('@qbis:x', 'Quentin Bis'),
        person('@qter:x', 'Quinn Ter')
      ])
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
        fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
      })
      fireEvent.change(screen.getByRole('combobox'), {
        target: { value: 'qu' }
      })
      await screen.findByRole('option', { name: /@qter:x/ }, { timeout: 2000 })
    })
    afterEach(async () => {
      await act(async () => {
        for (const finish of pending) finish({ ok: true, roomId: '!new' })
        await Promise.resolve()
      })
      mockApp.contacts.searchContacts.mockResolvedValue([])
      mockApp.rooms.startDirectChat.mockImplementation(() =>
        Promise.resolve({ ok: true as const, roomId: '!new' })
      )
    })

    it('pressing A, then B, then A again starts one conversation for each', async () => {
      fireEvent.click(quentin())
      await act(() => Promise.resolve())
      fireEvent.click(quinn())
      await bWaits()
      fireEvent.click(quentin())
      await act(() => Promise.resolve())

      expect(mockApp.rooms.startDirectChat.mock.calls).toEqual([
        ['@qbis:x', 'pointer'],
        ['@qter:x', 'pointer']
      ])
    })

    it('keyboard only: Enter on A, then B, then A again starts one conversation for each', async () => {
      moveTo(quentin())
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      await act(() => Promise.resolve())
      moveTo(quinn())
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      await bWaits()
      moveTo(quentin())
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      await act(() => Promise.resolve())

      expect(mockApp.rooms.startDirectChat.mock.calls).toEqual([
        ['@qbis:x', 'keyboard'],
        ['@qter:x', 'keyboard']
      ])
    })
  })
})

describe('QuickSwitcher, every message found', () => {
  const hit = (index: number): unknown => ({
    messageId: `$m${String(index)}`,
    roomId: '!general',
    sentAt: 1000 - index,
    senderName: 'Zed',
    text: `tulips ${String(index)}`
  })
  const hits = (from: number, to: number): unknown[] =>
    Array.from({ length: to - from + 1 }, (_, index) => hit(from + index))

  const answer = (pages: (after?: string) => ReturnType<typeof page>): void => {
    mockApp.messages.searchAllMessages.mockImplementation(
      (_query, _roomIds, after) => Promise.resolve(pages(after))
    )
  }

  const search = async (): Promise<void> => {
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
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
    })
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'tulips' }
    })
    await waitFor(
      () => {
        expect(mockApp.messages.searchAllMessages).toHaveBeenCalled()
      },
      { timeout: 2000 }
    )
    await act(() => Promise.resolve())
  }

  const rows = (): number =>
    screen
      .queryByTestId('switcher-messages')
      ?.querySelectorAll('[data-testid="switcher-option"]').length ?? 0
  const rowsBecome = (count: number): Promise<void> =>
    waitFor(() => {
      expect(rows()).toBe(count)
    })
  const more = (): HTMLElement => screen.getByTestId('switcher-more')

  beforeEach(() => {
    mockApp.messages.searchAllMessages.mockClear()
  })

  it('shows 20 messages, then the following ones on « Show more »', async () => {
    answer(() => page(hits(1, 30)))
    await search()
    await rowsBecome(20)
    expect(more().closest('button')).not.toBeNull()

    fireEvent.click(more())

    await rowsBecome(30)
    expect(screen.queryByTestId('switcher-more')).toBeNull()
  })

  it('offers no « Show more » when everything is shown', async () => {
    answer(() => page(hits(1, 20)))
    await search()

    await rowsBecome(20)
    expect(screen.queryByTestId('switcher-more')).toBeNull()
  })

  it('asks the next page of the server once the held ones are all shown', async () => {
    answer(after =>
      after === 'page2' ? page(hits(25, 40)) : page(hits(1, 25), 'page2')
    )
    await search()
    await rowsBecome(20)

    fireEvent.click(more())
    await rowsBecome(25)
    expect(
      mockApp.messages.searchAllMessages.mock.calls.some(call => call[2])
    ).toBe(false)

    fireEvent.click(more())

    await rowsBecome(40)
    expect(mockApp.messages.searchAllMessages).toHaveBeenLastCalledWith(
      'tulips',
      ['!general'],
      'page2'
    )
    expect(screen.queryByTestId('switcher-more')).toBeNull()
  })

  it('keeps what is shown, and « Show more », when the next page fails', async () => {
    mockApp.messages.searchAllMessages.mockImplementation(
      (_query, _roomIds, after) =>
        after
          ? Promise.reject(new Error('offline'))
          : Promise.resolve(page(hits(1, 5), 'page2'))
    )
    await search()
    await rowsBecome(5)

    fireEvent.click(more())
    await act(() => Promise.resolve())

    expect(rows()).toBe(5)
    expect(more()).toBeTruthy()
  })

  it.each([
    ['some messages', hits(1, 2)],
    ['no result', []]
  ])(
    'says the search covered part of the history, with %s',
    async (_, list) => {
      answer(() => page(list, null, false))
      await search()

      expect(await screen.findByTestId('switcher-incomplete')).toBeTruthy()
    }
  )

  it('says nothing of the sort when it covered everything', async () => {
    answer(() => page(hits(1, 2)))
    await search()
    await rowsBecome(2)

    expect(screen.queryByTestId('switcher-incomplete')).toBeNull()
  })

  it('gives the keyboard focus back to the search field when the last « Show more » goes away', async () => {
    answer(() => page(hits(1, 30)))
    await search()
    await rowsBecome(20)
    const button = more()
    button.focus()
    expect(document.activeElement).toBe(button)

    fireEvent.click(button)

    await waitFor(() => {
      expect(screen.queryByTestId('switcher-more')).toBeNull()
      expect(document.activeElement).toBe(screen.getByTestId('switcher-input'))
    })
  })
})

describe('QuickSwitcher, while the messages are searched', () => {
  const unanswered = (): void => {
    mockApp.messages.searchAllMessages.mockImplementation(
      () => new Promise(() => undefined)
    )
  }
  const type = (text: string): void => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    })
    client.setQueryData(chatKeys.rooms('account'), [entry])
    renderWithTheme(
      <QueryClientProvider client={client}>
        <QuickSwitcher />
      </QueryClientProvider>
    )
    act(() => {
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
    })
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: text }
    })
  }
  const asked = (): Promise<void> =>
    waitFor(
      () => {
        expect(mockApp.messages.searchAllMessages).toHaveBeenCalled()
      },
      { timeout: 2000 }
    )
  const progress = (): HTMLElement | null =>
    screen.queryByTestId('switcher-searching')
  const expectSearching = (): void => {
    const holder = screen.getByTestId('switcher-searching')
    const bars = screen.getAllByRole('progressbar', { name: /\S/ })
    expect(bars.some(bar => holder.contains(bar) || bar.contains(holder))).toBe(
      true
    )
  }

  beforeEach(() => {
    mockApp.messages.searchAllMessages.mockReset()
    unanswered()
  })
  afterEach(() => {
    mockApp.messages.searchAllMessages.mockImplementation(() =>
      Promise.resolve(page([]))
    )
  })

  it('shows a named progress as soon as words that match nothing are typed', () => {
    type('zzzz')

    expectSearching()
  })

  it('keeps the progress until the search answers, Create offered as before', async () => {
    type('zzzz')
    await asked()

    expect(
      await screen.findByTestId('switcher-create', undefined, { timeout: 2000 })
    ).toBeTruthy()
    expectSearching()
  })

  it('drops the progress once the search answers with nothing', async () => {
    mockApp.messages.searchAllMessages.mockImplementation(() =>
      Promise.resolve(page([]))
    )
    type('zzzz')
    expectSearching()
    await asked()

    await waitFor(() => {
      expect(progress()).toBeNull()
    })
  })

  it('drops the progress when the search fails', async () => {
    mockApp.messages.searchAllMessages.mockImplementation(() =>
      Promise.reject(new Error('offline'))
    )
    type('zzzz')
    expectSearching()
    await asked()

    await waitFor(() => {
      expect(progress()).toBeNull()
    })
  })

  it('shows no progress beside a room already found', async () => {
    type('general')
    await asked()

    expect(screen.getByTestId('switcher-option')).toBeTruthy()
    expect(progress()).toBeNull()
  })

  it('shows no progress before anything is typed', () => {
    type('')

    expect(progress()).toBeNull()
  })
})
