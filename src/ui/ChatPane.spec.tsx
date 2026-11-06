/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { type RoomEvent } from '@/domain/roomLine'
import {
  computeRole,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE' },
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
// The key, then the values it names: « header.addToContacts(Bob) »
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, vars?: Record<string, unknown>) => {
      const values = Object.values(vars ?? {}).filter(
        value => typeof value === 'string' && value !== ''
      )
      return values.length ? `${key}(${values.join(',')})` : key
    },
    lang: 'en'
  })
}))
// What jsdom cannot run, and what neither need is about
jest.mock('./ConversationComposer', () => ({
  ConversationComposer: () => null
}))
jest.mock('./useConversationUploads', () => ({
  useConversationUploads: () => ({
    attachments: { outgoing: null },
    progress: null,
    dialogs: null,
    attach: () => undefined,
    onDropFiles: () => undefined
  })
}))
jest.mock('./useMessageActions', () => ({
  useMessageActions: () => ({
    selection: { ids: null, stop: () => undefined, notify: () => undefined },
    composer: { clearDraft: () => undefined, reply: null },
    actionsFor: () => ({}),
    dialog: null
  })
}))
jest.mock('./useCommandSuggestions', () => ({
  useCommandSuggestions: () => ({ commands: [] })
}))
jest.mock('./useVoiceMessage', () => ({
  useVoiceMessage: () => ({ recorder: null, button: null })
}))
jest.mock('./calls/CallEntry', () => ({
  CallButton: () => null,
  OngoingCallBanner: () => null
}))
jest.mock('./lazyPanels', () => ({
  CallView: () => null,
  PollDialog: () => null,
  SpaceLanding: () => null
}))
// The room of the assistant of the user, when a spec names one
let mockAssistantRoomId: string | null = null
jest.mock('./useMyBot', () => ({
  ...jest.requireActual<object>('./useMyBot'),
  useMyBot: () => null,
  useIsMyAssistant: () => ({
    isUser: () => false,
    isRoom: (id: string | null | undefined) =>
      mockAssistantRoomId !== null && id === mockAssistantRoomId
  })
}))

const ME = '@alice:localhost'
const BOB = '@bob:localhost'
const ROOM = '!room:localhost'

/** The width of the window: MUI reads the breakpoints through matchMedia. */
function atWidth(width: number): void {
  // A window never resized: nobody is told of a change
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches:
        (!min || width >= Number(min[1])) && (!max || width <= Number(max[1])),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }
  })
}
const PHONE = 375
const DESKTOP = 1280

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false
})

const info = (overrides: Partial<RoomInfo> = {}): RoomInfo => ({
  roomId: ROOM,
  name: 'Bob',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all',
  ...overrides
})

/** « Bob created the conversation », « Alice joined »: no message yet. */
const ROOM_EVENTS: readonly RoomEvent[] = [
  { id: '$create', at: 1000, kind: 'created', actorId: BOB, actorName: 'Bob' },
  {
    id: '$join',
    at: 2000,
    kind: 'joined',
    actorId: ME,
    actorName: 'Alice',
    targetId: ME,
    targetName: 'Alice'
  }
]

interface Setup {
  room?: Partial<Room>
  info?: Partial<RoomInfo>
  events?: readonly RoomEvent[]
  /** The address book of the user; null: no address book (no ToM). */
  contacts?: readonly Contact[] | null
  ignored?: readonly string[]
  permissions?: Partial<RoomPermissions>
}

function renderPane(setup: Setup = {}): {
  /** The address book, wired to the app unless `contacts` is null. */
  directory: InMemoryDirectory
  /** The rooms, messages and blocked people of the account. */
  chatRepository: InMemoryChatRepository
  /**
   * Every read of the pane answered, the address book too unless the room
   * has no reason to read it: what is not shown by then never is. Called
   * with the menu open, whenever the screen reads the book.
   */
  settled: (isBookExpected?: boolean) => Promise<void>
} {
  const isDirect = (setup.room?.kind ?? 'direct') === 'direct'
  const chatRepository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Bob', kind: 'direct', ...setup.room })],
    messages: { [ROOM]: [] },
    infos: [info({ ...(isDirect ? { directUserId: BOB } : {}), ...setup.info })]
  })
  chatRepository.roomEvents[ROOM] = setup.events ?? []
  chatRepository.ignoredUsers = setup.ignored ?? []
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.members.set(ROOM, [member(ME, 'Alice'), member(BOB, 'Bob')])
  if (setup.permissions) {
    roomManagement.permissions.set(ROOM, {
      ...jest.requireActual<{ NO_PERMISSIONS: RoomPermissions }>(
        '@/domain/roomManagement'
      ).NO_PERMISSIONS,
      ...setup.permissions
    })
  }
  const directory = new InMemoryDirectory({ contacts: setup.contacts ?? [] })
  const hasBook = setup.contacts !== null
  // The book read, whichever screen reads it: what it hides is known then
  let isBookRead = false
  {
    const read = directory.fetchAddressBook.bind(directory)
    directory.fetchAddressBook = () => {
      isBookRead = true
      return read()
    }
  }
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(hasBook ? { directory } : {})
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <ChatPane
          roomId={ROOM}
          isInfoOpen={false}
          isListFolded={false}
          onToggleList={() => undefined}
          onToggleInfo={() => undefined}
          onSearch={() => undefined}
          onOpenThread={() => undefined}
          onOpenProfile={() => undefined}
          focusEventId={null}
          mentionInsertion={null}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return {
    directory,
    chatRepository,
    settled: async (isBookExpected = true) => {
      await waitFor(() => {
        expect(!hasBook || !isBookExpected || isBookRead).toBe(true)
        expect(client.isFetching()).toBe(0)
      })
    }
  }
}

/** The ancestors of the card inside the conversation, the card included. */
function boxesUpToTimeline(card: HTMLElement): HTMLElement[] {
  const timeline = screen.getByRole('log')
  const boxes: HTMLElement[] = []
  for (
    let box: HTMLElement | null = card;
    box && box !== timeline;
    box = box.parentElement
  ) {
    boxes.push(box)
  }
  return boxes
}

const openHeaderMenu = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'info.more' }))
  return screen.findByRole('menu')
}

/** The card comes after the last line of the room, in reading order. */
function followsTheLines(card: HTMLElement): boolean {
  const last = screen.getAllByTestId('room-line').at(-1)
  return (
    last !== undefined &&
    (last.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
  )
}

const ADD_BOB = 'header.addToContacts(Bob)'

const aContact = (
  userId: string,
  displayName: string,
  contactId?: string
): Contact => ({
  userId,
  displayName,
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null,
  ...(contactId ? { contactId } : {})
})

/** The user dismisses a toast or a dialog with Escape. */
const pressEscape = (): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape'
  })
}

beforeAll(() => {
  // jsdom lays nothing out
  globalThis.ResizeObserver = class {
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
})

beforeEach(() => {
  mockAssistantRoomId = null
  atWidth(DESKTOP)
})

describe('the empty card of a conversation with no message yet', () => {
  it.each<[string, Setup, string]>([
    ['a new direct chat', {}, 'header.congrats'],
    [
      'a new group',
      { room: { kind: 'discussion', name: 'Team' }, info: { name: 'Team' } },
      'header.congrats'
    ],
    ['a chat with a blocked person', { ignored: [BOB] }, 'header.blockedEmpty'],
    [
      'a room the user may not post in',
      {
        room: { kind: 'discussion', name: 'Team', postPowerLevel: 50 },
        info: { name: 'Team' },
        permissions: { ownPowerLevel: 0 }
      },
      'chat.noMessages'
    ],
    [
      'an empty broadcast channel',
      {
        room: { kind: 'broadcast', name: 'News', postPowerLevel: 50 },
        info: { name: 'News' },
        permissions: { ownPowerLevel: 100 }
      },
      'chat.channelCreated(News)'
    ]
  ])(
    'in %s, sits under the room lines, never over them',
    async (_case, setup, title) => {
      renderPane({ ...setup, events: ROOM_EVENTS })

      const created = await screen.findByText('roomLine.created(Bob)')
      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText(title)).toBeTruthy()
      // The lines are read first, the card comes after them
      const lines = screen.getAllByTestId('room-line')
      expect(lines.length).toBe(2)
      expect(lines[0]).toBe(created.closest('[data-testid="room-line"]'))
      expect(followsTheLines(card)).toBe(true)
      // In the flow of the conversation, not laid over it
      for (const box of boxesUpToTimeline(card)) {
        expect(getComputedStyle(box).position).not.toBe('absolute')
      }
    }
  )

  // D153 keeps the card of the assistant at the top of its room: where it
  // stands against the lines is an open question, not settled here
  it('in the room of the assistant, keeps the room lines readable, never laid over them', async () => {
    mockAssistantRoomId = ROOM
    renderPane({ events: ROOM_EVENTS })

    await screen.findByText('roomLine.created(Bob)')
    const card = await screen.findByTestId('empty-conversation')
    expect(screen.getAllByTestId('room-line').length).toBe(2)
    for (const box of boxesUpToTimeline(card)) {
      expect(getComputedStyle(box).position).not.toBe('absolute')
    }
  })

  it('without any room line, still shows its card in the middle of the conversation', async () => {
    renderPane({ events: [] })

    const card = await screen.findByTestId('empty-conversation')
    expect(within(card).getByText('header.congrats')).toBeTruthy()
    expect(screen.queryAllByTestId('room-line')).toEqual([])
    // Centred over the whole empty conversation, as before
    expect(
      boxesUpToTimeline(card).some(
        box =>
          getComputedStyle(box).position === 'absolute' &&
          getComputedStyle(box).alignItems === 'center'
      )
    ).toBe(true)
  })
})

describe('« Add to contacts » of a direct message with someone not in the book', () => {
  describe('on a phone', () => {
    beforeEach(() => {
      atWidth(PHONE)
    })

    it('offers it in the « … » menu of the header, with no banner', async () => {
      renderPane({ contacts: [] })

      const menu = await openHeaderMenu()
      expect(
        await within(menu).findByRole('menuitem', { name: ADD_BOB })
      ).toBeTruthy()
      // The book is known by now: the banner would be there
      expect(screen.queryByTestId('add-contact-banner')).toBeNull()
    })

    it('adds the person, says so, then no longer offers it', async () => {
      const { directory } = renderPane({ contacts: [] })

      const menu = await openHeaderMenu()
      fireEvent.click(
        await within(menu).findByRole('menuitem', { name: ADD_BOB })
      )

      await waitFor(async () => {
        expect(await directory.fetchOwnContacts()).toMatchObject([
          { userId: BOB, displayName: 'Bob' }
        ])
      })
      expect(
        (await screen.findByTestId('contact-added')).textContent
      ).toContain('profile.contactAdded(Bob)')
      // Once the book has the person, the menu no longer offers it
      await waitFor(async () => {
        const reopened = await openHeaderMenu()
        expect(
          within(reopened).queryByRole('menuitem', { name: ADD_BOB })
        ).toBeNull()
      })
    })

    it('says when the person could not be added', async () => {
      const { directory } = renderPane({ contacts: [] })
      directory.saveContact = () =>
        Promise.resolve({ ok: false, error: 'request_failed' })

      const menu = await openHeaderMenu()
      fireEvent.click(
        await within(menu).findByRole('menuitem', { name: ADD_BOB })
      )

      expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
      expect(await directory.fetchOwnContacts()).toEqual([])
    })

    it('shows no message before the user asks to add the person', async () => {
      const { settled } = renderPane({ contacts: [] })

      // Looked at with the menu closed: an open menu hides the rest
      await settled()
      expect(screen.queryByRole('alert')).toBeNull()
      const menu = await openHeaderMenu()
      expect(
        await within(menu).findByRole('menuitem', { name: ADD_BOB })
      ).toBeTruthy()
    })

    it('keeps saying it could not add the person until the user closes it', async () => {
      const { directory } = renderPane({ contacts: [] })
      directory.saveContact = () =>
        Promise.resolve({ ok: false, error: 'request_failed' })

      const menu = await openHeaderMenu()
      fireEvent.click(
        await within(menu).findByRole('menuitem', { name: ADD_BOB })
      )
      await screen.findByText(/^chat\.actionFailed/)
      // The menu closed, the message is all that is left on screen
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      })

      pressEscape()
      await waitFor(() => {
        expect(screen.queryByText(/^chat\.actionFailed/)).toBeNull()
      })
    })

    it('is not offered for someone already in the book', async () => {
      const { settled } = renderPane({
        contacts: [aContact(BOB, 'Bob', 'contact-bob')]
      })

      const menu = await openHeaderMenu()
      await settled()
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
      expect(screen.queryByTestId('add-contact-banner')).toBeNull()
    })

    it('is not offered without an address book', async () => {
      const { settled } = renderPane({ contacts: null })

      const menu = await openHeaderMenu()
      await settled()
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
    })

    it('is not offered for a blocked person', async () => {
      const { settled } = renderPane({ contacts: [], ignored: [BOB] })

      const menu = await openHeaderMenu()
      await settled(false)
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
    })

    it('is not offered in the room of the assistant', async () => {
      mockAssistantRoomId = ROOM
      const { settled } = renderPane({ contacts: [] })

      const menu = await openHeaderMenu()
      await settled(false)
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
    })
  })

  describe('on a large screen', () => {
    it('keeps the banner under the header, not a menu item', async () => {
      renderPane({ contacts: [] })

      const banner = await screen.findByTestId('add-contact-banner')
      expect(within(banner).getByRole('button', { name: ADD_BOB })).toBeTruthy()
      const menu = await openHeaderMenu()
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
    })

    it('shows neither for someone already in the book', async () => {
      const { settled } = renderPane({
        contacts: [aContact(BOB, 'Bob', 'contact-bob')]
      })

      const menu = await openHeaderMenu()
      await settled()
      expect(within(menu).queryByRole('menuitem', { name: ADD_BOB })).toBeNull()
      expect(screen.queryByTestId('add-contact-banner')).toBeNull()
    })

    it('still offers it when only someone else is in the book', async () => {
      renderPane({ contacts: [aContact('@carol:localhost', 'Carol', 'c1')] })

      const banner = await screen.findByTestId('add-contact-banner')
      expect(within(banner).getByRole('button', { name: ADD_BOB })).toBeTruthy()
    })

    // Contact.contactId: absent for the people of the organisation, whom
    // the user never added themselves
    it('still offers it for someone of the organisation the user never added', async () => {
      renderPane({ contacts: [aContact(BOB, 'Bob')] })

      const banner = await screen.findByTestId('add-contact-banner')
      expect(within(banner).getByRole('button', { name: ADD_BOB })).toBeTruthy()
    })

    it('goes when the user closes the banner, nothing added', async () => {
      const { directory } = renderPane({ contacts: [] })

      const banner = await screen.findByTestId('add-contact-banner')
      fireEvent.click(
        within(banner).getByRole('button', { name: 'common.close' })
      )

      await waitFor(() => {
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })
      expect(await directory.fetchOwnContacts()).toEqual([])
    })

    it('says nothing has been added before the user asks', async () => {
      renderPane({ contacts: [] })

      await screen.findByTestId('add-contact-banner')
      expect(screen.queryByText('profile.contactAdded(Bob)')).toBeNull()
    })

    it('lets the user close the message that the person was added', async () => {
      renderPane({ contacts: [] })

      fireEvent.click(await screen.findByRole('button', { name: ADD_BOB }))
      await screen.findByText('profile.contactAdded(Bob)')

      pressEscape()
      await waitFor(() => {
        expect(screen.queryByText('profile.contactAdded(Bob)')).toBeNull()
      })
    })

    it('says in the banner, not in a toast, that the person could not be added', async () => {
      const { directory } = renderPane({ contacts: [] })
      directory.saveContact = () =>
        Promise.resolve({ ok: false, error: 'request_failed' })

      const banner = await screen.findByTestId('add-contact-banner')
      fireEvent.click(within(banner).getByRole('button', { name: ADD_BOB }))

      expect((await within(banner).findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      expect(screen.getAllByText(/^chat\.actionFailed/)).toHaveLength(1)
    })
  })
})

describe('« Unblock » of a direct message with a blocked person', () => {
  it('unblocks the person once the user confirms', async () => {
    const { chatRepository } = renderPane({ ignored: [BOB] })

    fireEvent.click(
      await screen.findByRole('button', { name: 'header.unblockUser' })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'header.unblockTitle(Bob)'
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'header.unblock' })
    )

    await waitFor(() => {
      expect(chatRepository.ignoredUsers).toEqual([])
    })
    // The bar goes: the person may be written to again
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'header.unblockUser' })
      ).toBeNull()
    })
  })

  it('keeps the person blocked when the user closes the question', async () => {
    const { chatRepository } = renderPane({ ignored: [BOB] })

    fireEvent.click(
      await screen.findByRole('button', { name: 'header.unblockUser' })
    )
    await screen.findByRole('dialog', { name: 'header.unblockTitle(Bob)' })
    pressEscape()

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(chatRepository.ignoredUsers).toEqual([BOB])
    expect(
      screen.getByRole('button', { name: 'header.unblockUser' })
    ).toBeTruthy()
  })

  it('says when the person could not be unblocked', async () => {
    const { chatRepository } = renderPane({ ignored: [BOB] })
    chatRepository.failSendingWith('request_failed')

    fireEvent.click(
      await screen.findByRole('button', { name: 'header.unblockUser' })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'header.unblockTitle(Bob)'
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'header.unblock' })
    )

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /^chat\.actionFailed/
    )
    expect(chatRepository.ignoredUsers).toEqual([BOB])
    expect(
      screen.getByRole('button', { name: 'header.unblockUser' })
    ).toBeTruthy()
  })
})
