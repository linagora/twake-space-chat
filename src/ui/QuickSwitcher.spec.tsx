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

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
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
    searchAllMessages: jest.fn((): Promise<unknown[]> => Promise.resolve([]))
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
// The avatars tell their size: it is what the density changes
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
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true })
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
      mockApp.messages.searchAllMessages.mockResolvedValue([
        {
          messageId: '$m',
          roomId: '!general',
          sentAt: 1,
          senderName: 'Zed',
          text: 'zed said it'
        }
      ])
    })
    afterEach(() => {
      mockDisplay.density = 'comfortable'
      mockApp.contacts.searchContacts.mockResolvedValue([])
      mockApp.rooms.fetchPublicRooms.mockResolvedValue([])
      mockApp.messages.searchAllMessages.mockResolvedValue([])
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
      mockApp.messages.searchAllMessages.mockResolvedValue([])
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
      mockApp.messages.searchAllMessages.mockResolvedValue([
        {
          messageId: '$m',
          roomId: '!g',
          sentAt: 1,
          senderName: 'Zed',
          text: 'tulips said Zed'
        }
      ])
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

  // Writing to a person may take a few seconds right after the app loads
  // (the room index and the candidate rooms load first): the person chosen
  // shows it, and a second press starts no second conversation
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
    // In progress: busy, or disabled, as a screen reader reads it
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
      // Nothing left waiting for the next test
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
      // The same row, in place: no spinner instead of the name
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
      // Still there while the conversation is being made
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

  // Never a second conversation for one press: a person pressed again while
  // their conversation is still being made starts nothing, even when someone
  // else was chosen in between; that other person gets their own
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
    // In progress: busy, or disabled, as a screen reader reads it
    const isInProgress = (element: HTMLElement): boolean =>
      element.getAttribute('aria-busy') === 'true' ||
      element.getAttribute('aria-disabled') === 'true'
    // As the user sees it: B waits too, then A is pressed again
    const bWaits = (): Promise<void> =>
      waitFor(() => {
        expect(isInProgress(quinn())).toBe(true)
      })
    // Moves the active option with the arrows until it is `option`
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
      // The names are highlighted where they match: found by their Matrix id
      await screen.findByRole('option', { name: /@qter:x/ }, { timeout: 2000 })
    })
    afterEach(async () => {
      // Nothing left waiting for the next test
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
