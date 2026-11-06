/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type AssistantConsent } from '@/domain/assistantConsent'
import { type MyBot } from '@/domain/bot'
import { type Contact } from '@/domain/contact'
import { type Message, type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { type RoomEvent } from '@/domain/roomLine'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'
import { setRoomSearchMatches } from './roomSearchMatches'

/*
 * The conversation pane (header, waits, empty states, composer area, head of
 * the timeline, search bar, banners of a direct message): what the user
 * sees, whatever parts the pane is split into.
 */

// react-router ships as ES modules only
const mockNavigations: string[] = []
let mockAddress = ''
const mockAddressWrites: string[] = []
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => (to: string) => {
    mockNavigations.push(to)
  },
  useSearchParams: () => [
    new URLSearchParams(mockAddress),
    (change: (params: URLSearchParams) => URLSearchParams) => {
      mockAddressWrites.push(
        change(new URLSearchParams(mockAddress)).toString()
      )
    }
  ],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
// The keys, with what they are given: two labels never read the same
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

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

const ME = '@me:test'
const PEER = '@peer:test'
const ROOM = '!room:test'
const BOT: MyBot = { userId: '@bot_me:test', deviceId: 'BOT', masterKey: 'K' }

const anInfo = (overrides: Partial<RoomInfo> = {}): RoomInfo => ({
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all',
  ...overrides
})

/** The names the people of the room go by. */
const NAMES: Record<string, string> = {
  [ME]: 'Me',
  [PEER]: 'Peer',
  [BOT.userId]: 'Assistant'
}

/** A member who joined, with no power: the other party of a test. */
const member = (userId: string): RoomMemberDetail => ({
  userId,
  name: NAMES[userId] ?? userId,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false
})

const OWNER: RoomPermissions = {
  ...NO_PERMISSIONS,
  canInvite: true,
  canEncrypt: true,
  ownPowerLevel: ADMIN_LEVEL
}

interface Seed {
  /** The room as the list has it; none: not in the list. */
  room?: Room
  /** The room as its timeline has it; none: the user is not in it. */
  info?: RoomInfo
  messages?: readonly Message[]
  olderPages?: readonly (readonly Message[])[]
  /** The lines of the room: created, joined… */
  events?: readonly RoomEvent[]
  permissions?: RoomPermissions
  memberIds?: readonly string[]
  ignoredUsers?: readonly string[]
  syncState?: 'initial' | 'ready'
  /** The view of the room is still being read: its query never answers. */
  isViewPending?: boolean
  deletedBefore?: number
  bot?: MyBot
  publicPagesUrl?: string
  /** A public room of the directory: seen from outside. */
  isPublicOutside?: boolean
  /** The deployment has calls (LiveKit): the header offers one. */
  hasCalls?: boolean
  /** The room is the direct room of the user with their assistant. */
  isAssistantRoom?: boolean
  /** The address book of the user; none: no address book (no ToM). */
  contacts?: readonly Contact[]
}

interface PaneProps {
  isEmbedded?: boolean
  isInfoOpen?: boolean
  focusEventId?: string | null
  onToggleInfo?: () => void
  onSearch?: () => void
}

interface Pane {
  repository: InMemoryChatRepository
  /** The address book, wired to the app when the seed has `contacts`. */
  directory: InMemoryDirectory
  /**
   * Every read of the pane answered, the address book too unless the room
   * has no reason to read it: what is not shown by then never is.
   */
  settled: (isBookExpected?: boolean) => Promise<void>
}

function renderPane(seed: Seed, props: PaneProps = {}): Pane {
  const repository = new InMemoryChatRepository({
    rooms: seed.room ? [seed.room] : [],
    infos: seed.info ? [seed.info] : [],
    messages: { [ROOM]: seed.messages ?? [] },
    olderPages: seed.olderPages ? { [ROOM]: seed.olderPages } : {}
  })
  repository.syncState = seed.syncState ?? 'ready'
  if (seed.isViewPending) {
    repository.fetchRoomInfo = () => new Promise(() => undefined)
  }
  repository.ignoredUsers = seed.ignoredUsers ?? []
  repository.roomEvents[ROOM] = seed.events ?? []
  if (seed.deletedBefore !== undefined) {
    repository.deletedChats = { [ROOM]: { before_ts: seed.deletedBefore } }
  }
  const roomManagement = new InMemoryRoomManagement(ME)
  if (seed.permissions) roomManagement.permissions.set(ROOM, seed.permissions)
  if (seed.isAssistantRoom) {
    roomManagement.fetchDirectRoomId = () => Promise.resolve(ROOM)
  }
  if (seed.memberIds) {
    roomManagement.members.set(ROOM, seed.memberIds.map(member))
  }
  if (seed.isPublicOutside) {
    roomManagement.publicRooms = [
      {
        roomId: ROOM,
        alias: null,
        name: 'Outside',
        topic: null,
        memberCount: 9,
        access: 'open',
        kind: 'channel'
      }
    ]
  }
  const directory = new InMemoryDirectory({ contacts: seed.contacts ?? [] })
  const hasBook = seed.contacts !== undefined
  // The book read, whichever screen reads it: what it hides is known then
  let isBookRead = false
  const read = directory.fetchAddressBook.bind(directory)
  directory.fetchAddressBook = () => {
    isBookRead = true
    return read()
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(seed.bot && { botProvisioning: new InMemoryBotProvisioning(seed.bot) }),
    ...(seed.hasCalls && {
      calls: new InMemoryCalls(),
      callMedia: new InMemoryCallMedia()
    }),
    ...(hasBook && { directory })
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider
        value={{
          app,
          accountKey: ME,
          userId: ME,
          ...(seed.publicPagesUrl && { publicPagesUrl: seed.publicPagesUrl })
        }}
      >
        <ChatPane
          roomId={ROOM}
          isInfoOpen={props.isInfoOpen ?? false}
          onToggleInfo={props.onToggleInfo ?? (() => undefined)}
          onSearch={props.onSearch ?? (() => undefined)}
          onOpenThread={() => undefined}
          onOpenProfile={() => undefined}
          mentionInsertion={null}
          focusEventId={props.focusEventId ?? null}
          isListFolded={false}
          onToggleList={() => undefined}
          isEmbedded={props.isEmbedded ?? false}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return {
    repository,
    directory,
    settled: async (isBookExpected = true) => {
      await waitFor(() => {
        expect(!hasBook || !isBookExpected || isBookRead).toBe(true)
        expect(client.isFetching()).toBe(0)
      })
    }
  }
}

const channel = (overrides: Partial<Room> = {}): Room =>
  aRoom({ id: ROOM, name: 'General', ...overrides })
const direct = (overrides: Partial<Room> = {}): Room =>
  aRoom({
    id: ROOM,
    name: 'Peer',
    kind: 'direct',
    directUserId: PEER,
    ...overrides
  })
const directInfo = anInfo({ name: 'Peer', directUserId: PEER, memberCount: 2 })
/** A direct message with Peer, both in it. */
const DIRECT: Seed = { room: direct(), info: directInfo, memberIds: [ME, PEER] }
/** The direct room of the user with their assistant. */
const ASSISTANT_ROOM: Seed = {
  room: direct({ name: 'Assistant', directUserId: BOT.userId }),
  info: anInfo({ name: 'Assistant', directUserId: BOT.userId }),
  memberIds: [ME, BOT.userId],
  bot: BOT,
  isAssistantRoom: true
}

/** « Peer created the conversation », « Me joined »: no message yet. */
const ROOM_EVENTS: readonly RoomEvent[] = [
  {
    id: '$create',
    at: 1000,
    kind: 'created',
    actorId: PEER,
    actorName: 'Peer'
  },
  {
    id: '$join',
    at: 2000,
    kind: 'joined',
    actorId: ME,
    actorName: 'Me',
    targetId: ME,
    targetName: 'Me'
  }
]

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

const ADD_PEER = 'header.addToContacts {"name":"Peer"}'
const PEER_ADDED = 'profile.contactAdded {"name":"Peer"}'
const UNBLOCK_PEER = 'header.unblockTitle {"name":"Peer"}'

/** The pane once the room has come: its heading is its name. */
const opened = (name = 'General'): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name })

const composerField = (): HTMLElement | null =>
  screen.queryByRole('textbox', { name: 'chat.composer' })

const openHeaderMenu = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'info.more' }))
  return screen.findByRole('menu')
}

/** The user dismisses a toast or a dialog with Escape. */
const pressEscape = (): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape'
  })
}

// The text of the composer is a contenteditable: the browser writes the
// page, then says so with an input event
const typeInto = (field: HTMLElement, value: string): void => {
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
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

/** The card comes after the last line of the room, in reading order. */
function followsTheLines(card: HTMLElement): boolean {
  const last = screen.getAllByTestId('room-line').at(-1)
  return (
    last !== undefined &&
    (last.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
  )
}

describe('ChatPane', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  beforeEach(() => {
    // Set again before each test: Jest resets the mocks (`resetMocks`)
    atWidth(DESKTOP)
    mockNavigations.length = 0
    mockAddress = ''
    mockAddressWrites.length = 0
  })

  afterEach(() => {
    // The search of a room is kept out of the query cache
    act(() => {
      setRoomSearchMatches(ME, ROOM, null)
    })
    jest.useRealTimers()
  })

  describe('header', () => {
    it('names the room and shows its messages', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ id: '$1', text: 'hello there' })]
      })

      await opened()
      expect(await screen.findByText('hello there')).toBeTruthy()
    })

    it('counts the members of a channel under its name', async () => {
      renderPane({ room: channel(), info: anInfo({ memberCount: 3 }) })

      await opened()
      expect(screen.getByTestId('pane-subtitle').textContent).toBe(
        'info.members {"smart_count":3}'
      )
    })

    it('opens the info of the room from its name', async () => {
      const onToggleInfo = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onToggleInfo })

      await opened()
      fireEvent.click(screen.getByRole('button', { name: 'General' }))

      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('has the search and the « … » menu', async () => {
      const onSearch = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onSearch })

      await opened()
      expect(screen.getByTestId('header-more')).toBeTruthy()
      fireEvent.click(screen.getByTestId('header-search'))
      expect(onSearch).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('info-toggle')).toBeNull()
    })

    it('gives a direct message the status of the person, never a member count', async () => {
      renderPane(DIRECT)

      await opened('Peer')
      // No status nor presence known: the line under the name stays empty
      expect(screen.getByTestId('pane-subtitle').textContent).toBe('')
      expect(screen.queryByText(/info\.members/)).toBeNull()
    })

    it('marks a room where an assistant reads along', async () => {
      renderPane({ room: channel({ hasAssistant: true }), info: anInfo() })

      await opened()
      expect(screen.getByTestId('header-assistant')).toBeTruthy()
    })

    it('puts the search in the « … » on a phone, with the way back to the list', async () => {
      atWidth(PHONE)
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.getByTestId('back-to-list')).toBeTruthy()
      expect(screen.getByTestId('header-more')).toBeTruthy()
      expect(screen.queryByTestId('header-search')).toBeNull()
    })

    it('says it is loading while the room has not come', async () => {
      renderPane({ syncState: 'initial' })

      expect(
        await screen.findByRole('heading', { level: 1, name: 'common.loading' })
      ).toBeTruthy()
    })

    it('draws the avatar of the room beside its name', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(
        within(screen.getByTestId('pane-header')).getByText('GE')
      ).toBeTruthy()
    })

    it('marks no room where no assistant reads', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.queryByTestId('header-assistant')).toBeNull()
    })

    it('has no button to fold the list outside a call', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.queryByTestId('fold-list')).toBeNull()
    })

    it('starts a call from a room', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()],
        hasCalls: true
      })

      expect(await screen.findByTestId('start-call')).toBeTruthy()
    })

    it('starts no call from the room of the assistant', async () => {
      renderPane({ ...ASSISTANT_ROOM, messages: [aMessage()], hasCalls: true })

      await opened('Assistant')
      await screen.findByTestId('header-more')
      expect(screen.queryByTestId('start-call')).toBeNull()
    })

    it('opens the info from « Room info » of the « … », and leaves it open', async () => {
      const onToggleInfo = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onToggleInfo })

      await opened()
      fireEvent.click(screen.getByTestId('header-more'))
      fireEvent.click(await screen.findByTestId('menu-room-info'))
      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('keeps the info open from « Room info » of the « … »', async () => {
      const onToggleInfo = jest.fn()
      renderPane(
        { room: channel(), info: anInfo() },
        { onToggleInfo, isInfoOpen: true }
      )

      await opened()
      fireEvent.click(screen.getByTestId('header-more'))
      fireEvent.click(await screen.findByTestId('menu-room-info'))
      expect(onToggleInfo).not.toHaveBeenCalled()
    })
  })

  describe('inside Twake Space', () => {
    it('has the toggle of the side pane, without search, menu or way back', async () => {
      const onToggleInfo = jest.fn()
      renderPane(
        { room: channel(), info: anInfo(), messages: [aMessage()] },
        { isEmbedded: true, onToggleInfo }
      )

      const toggle = await screen.findByTestId('info-toggle')
      expect(toggle.getAttribute('aria-pressed')).toBe('false')
      expect(screen.queryByTestId('header-search')).toBeNull()
      expect(screen.queryByTestId('header-more')).toBeNull()
      fireEvent.click(toggle)
      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('presses the toggle while the info is open', async () => {
      renderPane(
        { room: channel(), info: anInfo(), messages: [aMessage()] },
        { isEmbedded: true, isInfoOpen: true }
      )

      const toggle = await screen.findByTestId('info-toggle')
      expect(toggle.getAttribute('aria-pressed')).toBe('true')
    })

    it('draws neither the avatar nor the mark of an assistant', async () => {
      renderPane(
        {
          room: channel({ hasAssistant: true }),
          info: anInfo(),
          messages: [aMessage()]
        },
        { isEmbedded: true }
      )

      const header = within(await screen.findByTestId('pane-header'))
      await screen.findByTestId('info-toggle')
      expect(header.queryByText('GE')).toBeNull()
      expect(screen.queryByTestId('header-assistant')).toBeNull()
    })

    it('greets an empty conversation with its own card', async () => {
      renderPane({ room: channel(), info: anInfo() }, { isEmbedded: true })

      const empty = await screen.findByTestId('empty-conversation')
      expect(within(empty).getByText('chat.emptyEmbed')).toBeTruthy()
      expect(composerField()).toBeTruthy()
    })
  })

  describe('waiting for the room', () => {
    it('shows the skeleton while the first sync runs, the composer under it', async () => {
      renderPane({ syncState: 'initial' })

      expect(await screen.findByTestId('chat-loading')).toBeTruthy()
      expect(screen.queryByTestId('empty-conversation')).toBeNull()
      // Today the composer is there before the room has come
      expect(composerField()).toBeTruthy()
    })

    it('keeps the search in the header on a phone, the « … » not ready yet', async () => {
      atWidth(PHONE)
      renderPane({ room: channel(), info: anInfo(), isViewPending: true })

      expect(await screen.findByTestId('chat-loading')).toBeTruthy()
      expect(screen.getByTestId('header-search')).toBeTruthy()
    })

    it('says something is wrong after 30 s, with a retry', async () => {
      jest.useFakeTimers()
      renderPane({ syncState: 'initial' })
      await act(() => jest.advanceTimersByTimeAsync(100))
      expect(screen.getByTestId('chat-loading')).toBeTruthy()

      await act(() => jest.advanceTimersByTimeAsync(30_000))

      const failed = screen.getByTestId('chat-loading-failed')
      expect(within(failed).getByRole('alert').textContent).toBe(
        'chat.loadingTooLong'
      )
      expect(
        within(failed).getByRole('button', { name: 'common.retry' })
      ).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
    })

    it('calls a room that never comes unavailable, once the sync settled', async () => {
      jest.useFakeTimers()
      renderPane({})
      await act(() => jest.advanceTimersByTimeAsync(100))
      expect(screen.getByTestId('chat-loading')).toBeTruthy()
      expect(screen.queryByTestId('room-unavailable')).toBeNull()

      await act(() => jest.advanceTimersByTimeAsync(4000))

      expect(screen.getByTestId('room-unavailable')).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    it('previews a room the user is not in at once, without a wait', async () => {
      renderPane({ syncState: 'initial', isPublicOutside: true })

      expect(await screen.findByTestId('room-unavailable')).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
      expect(
        screen.getByRole('heading', { level: 1, name: 'Outside' })
      ).toBeTruthy()
    })
  })

  describe('a space', () => {
    it('is no conversation: its card, no composer, no empty chat', async () => {
      renderPane({
        room: channel({ isSpace: true, name: 'Team' }),
        info: anInfo({ name: 'Team' })
      })

      await opened('Team')
      expect(await screen.findByTestId('space-open-info')).toBeTruthy()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
      expect(screen.queryByTestId('empty-conversation')).toBeNull()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
    })

    it('takes no call', async () => {
      renderPane({
        room: channel({ isSpace: true, name: 'Team' }),
        info: anInfo({ name: 'Team' }),
        hasCalls: true
      })

      await opened('Team')
      await screen.findByTestId('space-open-info')
      expect(screen.queryByTestId('start-call')).toBeNull()
    })
  })

  describe('an empty conversation', () => {
    it('greets with what a new channel offers, where the user may post', async () => {
      renderPane({ room: channel(), info: anInfo() })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congrats')).toBeTruthy()
      expect(within(card).getByText('header.congratsMembers')).toBeTruthy()
      expect(within(card).getByText('header.congratsHistory')).toBeTruthy()
      expect(within(card).getByText('header.congratsAdmins')).toBeTruthy()
      expect(within(card).queryByText('header.congratsEncrypted')).toBeNull()
      expect(composerField()).toBeTruthy()
    })

    it('says an encrypted channel is encrypted', async () => {
      renderPane({
        room: channel({ isEncrypted: true }),
        info: anInfo(),
        memberIds: [ME]
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(
        await within(card).findByText('header.congratsEncrypted')
      ).toBeTruthy()
    })

    it('says a direct chat in the clear is, and offers to encrypt it', async () => {
      renderPane({ ...DIRECT, permissions: OWNER })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congrats')).toBeTruthy()
      expect(within(card).getByText('header.congratsClear')).toBeTruthy()
      expect(within(card).getByText('header.congratsHistory')).toBeTruthy()
      expect(within(card).queryByText('header.congratsMembers')).toBeNull()
      expect(within(card).queryByText('header.congratsAdmins')).toBeNull()
      expect(await within(card).findByTestId('empty-encrypt')).toBeTruthy()
    })

    it('invites no reader to write in a read-only channel', async () => {
      renderPane({ room: channel({ postPowerLevel: 50 }), info: anInfo() })

      const card = await screen.findByTestId('empty-conversation')
      expect(await within(card).findByText('chat.noMessages')).toBeTruthy()
      expect(within(card).queryByText('header.congrats')).toBeNull()
    })

    it('hides the messages of a blocked person, not as a new chat', async () => {
      renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      const card = await screen.findByTestId('empty-conversation')
      expect(await within(card).findByText('header.blockedEmpty')).toBeTruthy()
    })

    it('presents an empty broadcast channel to a follower', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo()
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(
        within(card).getByText('chat.channelCreated {"name":"General"}')
      ).toBeTruthy()
      expect(within(card).getByText('chat.broadcastExplainer')).toBeTruthy()
      expect(screen.queryByTestId('invite-followers')).toBeNull()
      expect(screen.queryByTestId('empty-public-link')).toBeNull()
    })

    it('lets whoever may invite invite the followers of an empty broadcast', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo(),
        permissions: OWNER
      })

      const invite = await screen.findByTestId('invite-followers')
      expect(invite.textContent).toBe('chat.inviteFollowers')
    })

    it('offers the link of the public page of an empty broadcast', async () => {
      renderPane({
        room: channel({
          kind: 'broadcast',
          postPowerLevel: 50,
          isWorldReadable: true,
          isOpenToAll: true,
          hasPublicPage: true,
          alias: '#news:test'
        }),
        info: anInfo(),
        publicPagesUrl: 'https://pages.test'
      })

      const link = await screen.findByTestId('empty-public-link')
      expect(link.textContent).toBe('chat.copyPublicLink')
    })

    it('presents an empty broadcast channel inside Twake Space too', async () => {
      renderPane(
        {
          room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
          info: anInfo(),
          permissions: OWNER
        },
        { isEmbedded: true }
      )

      const card = await screen.findByTestId('empty-conversation')
      expect(
        within(card).getByText('chat.channelCreated {"name":"General"}')
      ).toBeTruthy()
      expect(await within(card).findByTestId('invite-followers')).toBeTruthy()
      expect(within(card).queryByText('chat.emptyEmbed')).toBeNull()
    })

    // D586: the card of an empty conversation goes under its room lines
    // Four values a row: a fourth parameter left out is taken for `done`
    it.each<[string, Seed, string, PaneProps]>([
      ['a new direct chat', DIRECT, 'header.congrats', {}],
      [
        'a new group',
        { room: channel({ name: 'Team' }), info: anInfo({ name: 'Team' }) },
        'header.congrats',
        {}
      ],
      [
        'a chat with a blocked person',
        { ...DIRECT, ignoredUsers: [PEER] },
        'header.blockedEmpty',
        {}
      ],
      [
        'a room the user may not post in',
        {
          room: channel({ name: 'Team', postPowerLevel: 50 }),
          info: anInfo({ name: 'Team' }),
          permissions: { ...NO_PERMISSIONS, ownPowerLevel: 0 }
        },
        'chat.noMessages',
        {}
      ],
      [
        'an empty broadcast channel',
        {
          room: channel({
            kind: 'broadcast',
            name: 'News',
            postPowerLevel: 50
          }),
          info: anInfo({ name: 'News' }),
          permissions: { ...NO_PERMISSIONS, ownPowerLevel: 100 }
        },
        'chat.channelCreated {"name":"News"}',
        {}
      ],
      [
        'a room inside Twake Space',
        { room: channel(), info: anInfo() },
        'chat.emptyEmbed',
        { isEmbedded: true }
      ]
    ])(
      'in %s, sits under the room lines, never over them',
      async (_case, seed, title, props) => {
        renderPane({ ...seed, events: ROOM_EVENTS }, props)

        const created = await screen.findByText(/^roomLine\.created/)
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
      renderPane({ ...ASSISTANT_ROOM, events: ROOM_EVENTS })

      await screen.findByText(/^roomLine\.created/)
      const card = await screen.findByTestId('empty-conversation')
      expect(screen.getAllByTestId('room-line').length).toBe(2)
      for (const box of boxesUpToTimeline(card)) {
        expect(getComputedStyle(box).position).not.toBe('absolute')
      }
    })

    it('in an upgraded room, sits under the link to the older room', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' })
      })

      const link = await screen.findByTestId('room-predecessor')
      const card = await screen.findByTestId('empty-conversation')
      expect(
        link.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING
      ).not.toBe(0)
      for (const box of boxesUpToTimeline(card)) {
        expect(getComputedStyle(box).position).not.toBe('absolute')
      }
    })

    it('without any room line, still shows its card in the middle of the conversation', async () => {
      renderPane(DIRECT)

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

  describe('the composer area', () => {
    it('has the composer where the user may post', async () => {
      renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })

      await opened()
      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })
      expect(field.getAttribute('aria-disabled')).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    it('keeps the composer disabled in a broadcast the user only reads', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo(),
        messages: [aMessage()]
      })

      const cannot = await screen.findByTestId('cannot-post')
      const field = within(cannot).getByRole('textbox', {
        name: 'chat.cannotPost'
      })
      expect(field.getAttribute('aria-disabled')).toBe('true')
      expect(composerField()).toBeNull()
    })

    it('says why the composer is disabled in a read-only channel', async () => {
      renderPane({
        room: channel({ postPowerLevel: 50 }),
        info: anInfo(),
        messages: [aMessage()]
      })

      const cannot = await screen.findByTestId('cannot-post')
      expect(
        within(cannot).getByRole('textbox', { name: 'chat.cannotPostAlone' })
      ).toBeTruthy()
    })

    it('points an upgraded room to the one that replaces it', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ replacedBy: '!new:test' }),
        messages: [aMessage()]
      })

      expect(await screen.findByTestId('room-replaced')).toBeTruthy()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    it('says the other person left a direct chat, in place of the composer', async () => {
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      expect(await screen.findByTestId('user-unavailable')).toBeTruthy()
      expect(composerField()).toBeNull()
    })

    it('shows the problem of a message that could not be sent', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      repository.failSendingWith('request_failed')

      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })
      typeInto(field, 'lost words')
      fireEvent.click(await screen.findByTestId('composer-send'))

      const problem = await screen.findByTestId('composer-problem')
      expect(problem.textContent).toMatch(/^chat\.sendFailed/)
      fireEvent.click(within(problem).getByRole('button'))
      await waitFor(() => {
        expect(screen.queryByTestId('composer-problem')).toBeNull()
      })
    })

    it('says the room is not ready when a message goes out too early', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      repository.failSendingWith('room_not_ready')

      typeInto(
        await screen.findByRole('textbox', { name: 'chat.composer' }),
        'too soon'
      )
      fireEvent.click(await screen.findByTestId('composer-send'))

      expect((await screen.findByTestId('composer-problem')).textContent).toBe(
        'chat.notReady'
      )
    })
  })

  describe('« Unblock » of a direct message with a blocked person', () => {
    it('takes the place of the composer', async () => {
      renderPane({
        ...DIRECT,
        ignoredUsers: [PEER],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      const bar = await screen.findByTestId('unblock-bar')
      expect(within(bar).getByTestId('unblock-user')).toBeTruthy()
      expect(composerField()).toBeNull()
    })

    it('unblocks the person once the user confirms', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      const dialog = await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'header.unblock' })
      )

      await waitFor(() => {
        expect(repository.ignoredUsers).toEqual([])
      })
      // The bar goes: the person may be written to again
      await waitFor(() => {
        expect(
          screen.queryByRole('button', { name: 'header.unblockUser' })
        ).toBeNull()
      })
    })

    it('keeps the person blocked when the user closes the question', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      pressEscape()

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      expect(repository.ignoredUsers).toEqual([PEER])
      expect(
        screen.getByRole('button', { name: 'header.unblockUser' })
      ).toBeTruthy()
    })

    it('says when the person could not be unblocked', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })
      repository.failSendingWith('request_failed')

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      const dialog = await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'header.unblock' })
      )

      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      expect(repository.ignoredUsers).toEqual([PEER])
      expect(
        screen.getByRole('button', { name: 'header.unblockUser' })
      ).toBeTruthy()
    })
  })

  describe('« Add to contacts » of a direct message with someone not in the book', () => {
    describe('on a phone', () => {
      beforeEach(() => {
        atWidth(PHONE)
      })

      it('offers it in the « … » menu of the header, with no banner', async () => {
        renderPane({ ...DIRECT, contacts: [] })

        const menu = await openHeaderMenu()
        expect(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        ).toBeTruthy()
        // The book is known by now: the banner would be there
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })

      it('adds the person, says so, then no longer offers it', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        )

        await waitFor(async () => {
          expect(await directory.fetchOwnContacts()).toMatchObject([
            { userId: PEER, displayName: 'Peer' }
          ])
        })
        expect(
          (await screen.findByTestId('contact-added')).textContent
        ).toContain(PEER_ADDED)
        // Once the book has the person, the menu no longer offers it
        await waitFor(async () => {
          const reopened = await openHeaderMenu()
          expect(
            within(reopened).queryByRole('menuitem', { name: ADD_PEER })
          ).toBeNull()
        })
      })

      it('says when the person could not be added', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        )

        expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
        expect(await directory.fetchOwnContacts()).toEqual([])
      })

      it('shows no message before the user asks to add the person', async () => {
        const { settled } = renderPane({ ...DIRECT, contacts: [] })

        // Looked at with the menu closed: an open menu hides the rest
        await settled()
        expect(screen.queryByRole('alert')).toBeNull()
        const menu = await openHeaderMenu()
        expect(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        ).toBeTruthy()
      })

      it('keeps saying it could not add the person until the user closes it', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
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
          ...DIRECT,
          contacts: [aContact(PEER, 'Peer', 'contact-peer')]
        })

        const menu = await openHeaderMenu()
        await settled()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })

      it('is not offered without an address book', async () => {
        const { settled } = renderPane(DIRECT)

        const menu = await openHeaderMenu()
        await settled()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })

      it('is not offered for a blocked person', async () => {
        const { settled } = renderPane({
          ...DIRECT,
          contacts: [],
          ignoredUsers: [PEER]
        })

        const menu = await openHeaderMenu()
        await settled(false)
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })

      it('is not offered in the room of the assistant', async () => {
        const { settled } = renderPane({ ...ASSISTANT_ROOM, contacts: [] })

        const menu = await openHeaderMenu()
        await settled(false)
        expect(
          within(menu).queryByRole('menuitem', {
            name: /^header\.addToContacts/
          })
        ).toBeNull()
      })
    })

    describe('on a large screen', () => {
      it('keeps the banner under the header, not a menu item', async () => {
        renderPane({ ...DIRECT, contacts: [] })

        const banner = await screen.findByTestId('add-contact-banner')
        expect(
          within(banner).getByRole('button', { name: ADD_PEER })
        ).toBeTruthy()
        const menu = await openHeaderMenu()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })

      it('shows neither for someone already in the book', async () => {
        const { settled } = renderPane({
          ...DIRECT,
          contacts: [aContact(PEER, 'Peer', 'contact-peer')]
        })

        const menu = await openHeaderMenu()
        await settled()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })

      it('still offers it when only someone else is in the book', async () => {
        renderPane({
          ...DIRECT,
          contacts: [aContact('@carol:test', 'Carol', 'c1')]
        })

        const banner = await screen.findByTestId('add-contact-banner')
        expect(
          within(banner).getByRole('button', { name: ADD_PEER })
        ).toBeTruthy()
      })

      // Contact.contactId: absent for the people of the organisation, whom
      // the user never added themselves
      it('still offers it for someone of the organisation the user never added', async () => {
        renderPane({ ...DIRECT, contacts: [aContact(PEER, 'Peer')] })

        const banner = await screen.findByTestId('add-contact-banner')
        expect(
          within(banner).getByRole('button', { name: ADD_PEER })
        ).toBeTruthy()
      })

      it('goes when the user closes the banner, nothing added', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })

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
        renderPane({ ...DIRECT, contacts: [] })

        await screen.findByTestId('add-contact-banner')
        expect(screen.queryByText(PEER_ADDED)).toBeNull()
      })

      it('lets the user close the message that the person was added', async () => {
        renderPane({ ...DIRECT, contacts: [] })

        fireEvent.click(await screen.findByRole('button', { name: ADD_PEER }))
        await screen.findByText(PEER_ADDED)

        pressEscape()
        await waitFor(() => {
          expect(screen.queryByText(PEER_ADDED)).toBeNull()
        })
      })

      it('says in the banner, not in a toast, that the person could not be added', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const banner = await screen.findByTestId('add-contact-banner')
        fireEvent.click(within(banner).getByRole('button', { name: ADD_PEER }))

        expect((await within(banner).findByRole('alert')).textContent).toMatch(
          /^chat\.actionFailed/
        )
        expect(screen.getAllByText(/^chat\.actionFailed/)).toHaveLength(1)
      })
    })
  })

  describe('the head of the timeline', () => {
    // A first page that fills the timeline: no older page loads by itself
    beforeEach(() => {
      jest
        .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
        .mockReturnValue(1000)
      jest
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockReturnValue(400)
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('loads older messages on request', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ id: '$2', sentAt: 2 })],
        olderPages: [[aMessage({ id: '$1', sentAt: 1, text: 'old one' })]]
      })

      fireEvent.click(await screen.findByRole('button', { name: 'chat.older' }))

      expect(await screen.findByText('old one')).toBeTruthy()
    })

    it('links an upgraded room to the history of the room it continues', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' }),
        messages: [aMessage()]
      })

      const link = await screen.findByTestId('room-predecessor')
      expect(within(link).getByText('chat.continuesOlder')).toBeTruthy()
      fireEvent.click(
        within(link).getByRole('button', { name: 'chat.openPredecessor' })
      )
      expect(mockNavigations).toEqual([
        `/rooms/${encodeURIComponent('!old:test')}`
      ])
    })

    it('has no older history to show while older messages remain', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' }),
        messages: [aMessage({ id: '$2', sentAt: 2 })],
        olderPages: [[aMessage({ id: '$1', sentAt: 1 })]]
      })

      expect(
        await screen.findByRole('button', { name: 'chat.older' })
      ).toBeTruthy()
      expect(screen.queryByTestId('room-predecessor')).toBeNull()
    })

    it('says the history before a Delete chat is hidden', async () => {
      const before = Date.UTC(2026, 0, 15)
      renderPane({
        room: channel(),
        info: anInfo(),
        deletedBefore: before,
        messages: [aMessage({ id: '$2', sentAt: before + 1000, text: 'back' })]
      })

      const notice = await screen.findByTestId('chat-deleted-before')
      expect(notice.textContent).toBe(
        'chat.deletedBefore {"date":"January 15, 2026"}'
      )
    })
  })

  describe('the bar of a search of the room', () => {
    const matches = { query: 'cat', messageIds: ['$3', '$2', '$1'] }
    const messages = [
      aMessage({ id: '$1', sentAt: 1 }),
      aMessage({ id: '$2', sentAt: 2 }),
      aMessage({ id: '$3', sentAt: 3 })
    ]

    it('counts the messages found before one is shown', async () => {
      renderPane({ room: channel(), info: anInfo(), messages })
      await opened()

      act(() => {
        setRoomSearchMatches(ME, ROOM, matches)
      })

      expect(screen.getByTestId('search-match-position').textContent).toBe(
        'chat.searchCount {"smart_count":3}'
      )
    })

    it('goes from the message shown to the older and the newer', async () => {
      mockAddress = 'q=cat&event=%242'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$2' }
      )
      await opened()

      expect(screen.getByTestId('search-match-position').textContent).toBe(
        'chat.searchPosition {"index":2,"count":3}'
      )
      fireEvent.click(screen.getByTestId('search-match-older'))
      expect(mockAddressWrites.at(-1)).toBe('q=cat&event=%241')
      fireEvent.click(screen.getByTestId('search-match-newer'))
      expect(mockAddressWrites.at(-1)).toBe('q=cat&event=%243')
    })

    it('has no newer message past the newest found', async () => {
      mockAddress = 'q=cat&event=%243'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$3' }
      )
      await opened()

      expect(
        screen.getByTestId('search-match-newer').hasAttribute('disabled')
      ).toBe(true)
      expect(
        screen.getByTestId('search-match-older').hasAttribute('disabled')
      ).toBe(false)
    })

    it('ends the search on close', async () => {
      mockAddress = 'q=cat&event=%242'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$2' }
      )
      await opened()

      fireEvent.click(screen.getByTestId('search-match-close'))

      expect(screen.queryByTestId('search-match-bar')).toBeNull()
      expect(mockAddressWrites.at(-1)).toBe('')
    })
  })

  describe('the assistant of the user', () => {
    const encryptedChannel = channel({ isEncrypted: true })

    it('is offered to the owner of an encrypted room', async () => {
      renderPane({
        room: encryptedChannel,
        info: anInfo(),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      const invite = await screen.findByTestId('header-invite-assistant')
      expect(invite.hasAttribute('disabled')).toBe(false)
      expect(screen.queryByTestId('header-assistant-pending')).toBeNull()
      // Warned first (D128)
      fireEvent.click(invite)
      expect(await screen.findByTestId('assistant-privacy-invite')).toBeTruthy()
    })

    it('waits, disabled, while the others have not accepted it', async () => {
      const consent: AssistantConsent = {
        requests: [{ assistantId: BOT.userId, requesterId: ME, at: 1 }],
        answers: []
      }
      renderPane({
        room: encryptedChannel,
        info: anInfo({ assistantConsent: consent }),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      const pending = await screen.findByTestId('header-assistant-pending')
      expect(pending.hasAttribute('disabled')).toBe(true)
      expect(screen.queryByTestId('header-invite-assistant')).toBeNull()
    })

    it('is not offered in a room in the clear', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      await opened()
      await screen.findByTestId('header-more')
      expect(screen.queryByTestId('header-invite-assistant')).toBeNull()
      expect(screen.queryByTestId('header-assistant-pending')).toBeNull()
    })
  })
})
