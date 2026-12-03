/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type AssistantConsent } from '@/domain/assistantConsent'
import { type MyBot } from '@/domain/bot'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { type Contact } from '@/domain/contact'
import { type Message, type RoomInfo } from '@/domain/message'
import { type RoomReadState } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type RoomEvent } from '@/domain/roomLine'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  computeRole,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { expandCall } from './calls/callPlacement'
import { ChatAppProvider } from './chatAppContext'
import { formatShortDate } from './format'
import { setRoomSearchMatches } from './roomSearchMatches'
import { savePosition, savedPosition } from './scrollMemory'

/*
 * The conversation pane (header, waits, empty states, composer area, head of
 * the timeline, search bar, banners of a direct message): what the user
 * sees, whatever parts the pane is split into.
 */

// react-router ships as ES modules only
const mockNavigations: string[] = []
/** What the screen that opened the room left in its navigation (D509). */
let mockLocationState: unknown = null
let mockAddress = ''
const mockAddressWrites: string[] = []
jest.mock('react-router', () => ({
  useLocation: () => ({
    pathname: '/',
    search: '',
    state: mockLocationState,
    key: 'k'
  }),
  useNavigate: () => (to: string) => {
    mockNavigations.push(to)
  },
  useSearchParams: () => [
    new URLSearchParams(mockAddress),
    (
      change:
        ((params: URLSearchParams) => URLSearchParams) | Record<string, string>
    ) => {
      // A whole new address replaces the one read (« Go to a date »)
      if (typeof change !== 'function') {
        mockAddress = new URLSearchParams(change).toString()
      }
      mockAddressWrites.push(
        (typeof change === 'function'
          ? change(new URLSearchParams(mockAddress))
          : new URLSearchParams(change)
        ).toString()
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
  isCreator: false,
  isOwner: false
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
  /**
   * The sync has not brought the room yet: the view answers « not there »
   * (null) until `arrive`, which also ends the first sync.
   */
  isRoomLate?: boolean
  /** The timeline is still being read: it answers at the first `receive`. */
  isTimelinePending?: boolean
  deletedBefore?: number
  bot?: MyBot
  publicPagesUrl?: string
  /** A public room of the directory: seen from outside. */
  isPublicOutside?: boolean
  /** The deployment has calls (LiveKit): the header offers one. */
  hasCalls?: boolean
  /** The room is the direct room of the user with their assistant. */
  isAssistantRoom?: boolean
  /** The deployment has the Scribe (the AI of the composer). */
  hasScribe?: boolean
  /** The address book of the user; none: no address book (no ToM). */
  contacts?: readonly Contact[]
  /** What the user has read of the room, as the sync says it. */
  readStates?: readonly RoomReadState[]
  /** The ids of the pinned messages of the room, the last pinned last. */
  pinnedIds?: readonly string[]
  /** The presence of the people; none: no presence. */
  presence?: InMemoryPresence
}

interface PaneProps {
  isEmbedded?: boolean
  isInfoOpen?: boolean
  focusEventId?: string | null
  onToggleInfo?: () => void
  onSearch?: () => void
  onOpenThread?: (threadId: string) => void
}

interface Pane {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  /** The messages of the room are now these, as a sync would bring them. */
  receive: (messages: readonly Message[]) => Promise<void>
  /** The address now links to this message, or to none. */
  follow: (focusEventId: string | null) => void
  /** The room comes (needs `isRoomLate`), as a sync would bring it. */
  arrive: () => Promise<void>
  /** The user joins the call of the room (needs `hasCalls`). */
  joinCall: () => Promise<void>
  /** The user goes to another room and comes back: the pane opens again. */
  reopen: () => void
  /** The address book, wired to the app when the seed has `contacts`. */
  directory: InMemoryDirectory
  /**
   * Every read of the pane answered, the address book too unless the room
   * has no reason to read it: what is not shown by then never is.
   */
  settled: (isBookExpected?: boolean) => Promise<void>
}

function renderPane(seed: Seed, props: PaneProps = {}): Pane {
  // Read again on every fetch: `receive` changes it in place
  const served: Message[] = [...(seed.messages ?? [])]
  const repository = new InMemoryChatRepository({
    rooms: seed.room ? [seed.room] : [],
    infos: seed.info ? [seed.info] : [],
    messages: { [ROOM]: served },
    olderPages: seed.olderPages ? { [ROOM]: seed.olderPages } : {},
    ...(seed.readStates && { readStates: seed.readStates })
  })
  repository.syncState = seed.syncState ?? 'ready'
  if (seed.isViewPending) {
    repository.fetchRoomInfo = () => new Promise(() => undefined)
  }
  let hasArrived = !seed.isRoomLate
  if (seed.isRoomLate) {
    const readInfo = repository.fetchRoomInfo.bind(repository)
    repository.fetchRoomInfo = roomId =>
      hasArrived ? readInfo(roomId) : Promise.resolve(null)
  }
  let releaseTimeline = (): void => undefined
  if (seed.isTimelinePending) {
    const readTimeline = repository.fetchRoomMessages.bind(repository)
    const held = new Promise<void>(resolve => {
      releaseTimeline = resolve
    })
    repository.fetchRoomMessages = roomId =>
      held.then(() => readTimeline(roomId))
  }
  repository.ignoredUsers = seed.ignoredUsers ?? []
  repository.roomEvents[ROOM] = seed.events ?? []
  if (seed.pinnedIds) repository.pinnedIds.set(ROOM, [...seed.pinnedIds])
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
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(seed.bot && { botProvisioning: new InMemoryBotProvisioning(seed.bot) }),
    ...(seed.hasCalls && {
      calls: new InMemoryCalls(),
      callMedia: new InMemoryCallMedia()
    }),
    ...(hasBook && { directory }),
    ...(seed.presence && { presence: seed.presence }),
    ...(seed.hasScribe && {
      scribe: {
        isSignedIn: () => true,
        signIn: () => Promise.resolve(),
        host: () => 'ai.test',
        rewrite: (_roomId: string, _prompt: string, text: string) =>
          Promise.resolve(text)
      }
    })
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  // ChatPane is keyed by its room: opened again, it mounts again
  let opening = 0
  let linked = props.focusEventId ?? null
  const tree = (focusEventId: string | null): ReactElement => (
    <QueryClientProvider client={client}>
      <ChatAppProvider
        value={{
          app,
          accountKey: ME,
          userId: ME,
          ...(seed.publicPagesUrl && { publicPagesUrl: seed.publicPagesUrl })
        }}
      >
        {withToasts(
          <ChatPane
            key={opening}
            roomId={ROOM}
            isInfoOpen={props.isInfoOpen ?? false}
            onToggleInfo={props.onToggleInfo ?? (() => undefined)}
            onSearch={props.onSearch ?? (() => undefined)}
            onOpenThread={props.onOpenThread ?? (() => undefined)}
            onOpenProfile={() => undefined}
            focusEventId={focusEventId}
            isListFolded={false}
            onToggleList={() => undefined}
            isEmbedded={props.isEmbedded ?? false}
          />
        )}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree(props.focusEventId ?? null))
  return {
    repository,
    analytics,
    follow: focusEventId => {
      linked = focusEventId
      rerender(themed(tree(focusEventId)))
    },
    reopen: () => {
      opening += 1
      rerender(themed(tree(linked)))
    },
    receive: async messages => {
      served.splice(0, served.length, ...messages)
      releaseTimeline()
      await act(() => client.invalidateQueries())
    },
    arrive: async () => {
      hasArrived = true
      repository.syncState = 'ready'
      await act(() => client.invalidateQueries())
    },
    joinCall: async () => {
      await act(async () => {
        await app.calls.callControls?.join(
          ROOM,
          DEFAULT_CALL_CHOICE,
          false,
          'pointer'
        )
      })
    },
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

const ADD_PEER = 'header.addContact'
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
    mockLocationState = null
    mockAddress = ''
    mockAddressWrites.length = 0
  })

  afterEach(() => {
    // First: a test that failed under fake timers never leaves them on
    jest.useRealTimers()
    // The search of a room is kept out of the query cache
    act(() => {
      setRoomSearchMatches(ME, ROOM, null)
    })
  })

  describe('header', () => {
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

    // #1297, D761: the person of the open direct message is read every
    // 15 s; the authors of a channel once a minute
    describe('the presence it watches', () => {
      function watchedPresence(): {
        presence: InMemoryPresence
        watched: unknown[][]
      } {
        const presence = new InMemoryPresence()
        const watched: unknown[][] = []
        presence.subscribeShown = (...watch: unknown[]) => {
          watched.push(watch)
          return () => undefined
        }
        return { presence, watched }
      }

      it('watches the person of a direct message as a priority', async () => {
        const { presence, watched } = watchedPresence()
        presence.statuses.set(PEER, 'Lunch')
        renderPane({ ...DIRECT, presence })

        await opened('Peer')
        await waitFor(() => {
          expect(screen.getByTestId('pane-subtitle').textContent).toContain(
            'Lunch'
          )
        })
        expect(watched).toContainEqual([PEER, { priority: true }])
      })

      it('watches the author of a message of a channel with no priority', async () => {
        const { presence, watched } = watchedPresence()
        renderPane({
          room: channel(),
          info: anInfo(),
          memberIds: [ME, PEER],
          messages: [aMessage({ senderId: PEER, senderName: 'Peer' })],
          presence
        })

        await opened()
        await waitFor(() => {
          expect(watched.map(watch => watch[0])).toContain(PEER)
        })
        expect(watched).not.toContainEqual([PEER, { priority: true }])
      })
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

    it('opens the info from « Group info » of the « … », and leaves it open', async () => {
      const onToggleInfo = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onToggleInfo })

      await opened()
      fireEvent.click(screen.getByTestId('header-more'))
      fireEvent.click(await screen.findByTestId('menu-room-info'))
      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('keeps the info open from « Group info » of the « … »', async () => {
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
    // Feedback 2026-11-18: the header jumped when the room came (no avatar,
    // a « Loading » title, then both): its place is held meanwhile
    it('holds the place of the avatar and of the name in the header while the room has not come', async () => {
      renderPane({ syncState: 'initial' })

      const header = await screen.findByTestId('pane-header')
      expect(within(header).getByTestId('header-skeleton-avatar')).toBeTruthy()
      expect(within(header).getByTestId('header-skeleton-title')).toBeTruthy()
    })

    it('holds the place of the avatar while the room is known by name but its view is late', async () => {
      renderPane({ room: channel(), info: anInfo(), isViewPending: true })

      const header = await screen.findByTestId('pane-header')
      expect(within(header).getByTestId('header-skeleton-avatar')).toBeTruthy()
    })

    it('draws no skeleton in the header once the room has come', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      const header = screen.getByTestId('pane-header')
      expect(within(header).queryByTestId('header-skeleton-avatar')).toBeNull()
      expect(within(header).queryByTestId('header-skeleton-title')).toBeNull()
    })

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

    describe('the composer keeps its place under the skeleton', () => {
      /** Every composer field the page has drawn, away or there, in order. */
      function watchComposer(): { seen: () => string[] } {
        const seen: string[] = []
        const note = (): void => {
          const field = composerField()
          const state =
            field === null
              ? 'absent'
              : field.getAttribute('aria-disabled') === 'true'
                ? 'disabled'
                : 'enabled'
          if (seen[seen.length - 1] !== state) seen.push(state)
        }
        const observer = new MutationObserver(note)
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true
        })
        note()
        return { seen: () => seen }
      }

      it('is disabled, with its usual placeholder, while the room is awaited, and enabled when it comes', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          isRoomLate: true,
          syncState: 'initial'
        })
        const composer = watchComposer()

        expect(await screen.findByTestId('chat-loading')).toBeTruthy()
        await pane.settled()
        expect(composerField()).not.toBeNull()
        expect(composerField()?.getAttribute('aria-disabled')).toBe('true')
        expect(screen.queryByTestId('cannot-post')).toBeNull()

        await pane.arrive()
        await opened()
        await waitFor(() => {
          expect(composerField()?.getAttribute('aria-disabled')).toBeNull()
        })
        // Never away between the first render and the room: no flash
        expect(composer.seen()).not.toContain('absent')
        expect(screen.queryByTestId('chat-loading')).toBeNull()
      })

      it('goes away once the room is really absent: settled, no composer (D166)', async () => {
        jest.useFakeTimers()
        renderPane({ isRoomLate: true })
        await act(() => jest.advanceTimersByTimeAsync(100))
        expect(screen.getByTestId('chat-loading')).toBeTruthy()
        expect(composerField()).not.toBeNull()
        expect(composerField()?.getAttribute('aria-disabled')).toBe('true')

        await act(() => jest.advanceTimersByTimeAsync(4000))

        expect(screen.getByTestId('room-unavailable')).toBeTruthy()
        expect(composerField()).toBeNull()
        expect(screen.queryByTestId('cannot-post')).toBeNull()
      })
    })

    it('previews a room the user is not in at once, without a wait', async () => {
      renderPane({ syncState: 'initial', isPublicOutside: true })

      expect(await screen.findByTestId('room-unavailable')).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
      expect(
        screen.getByRole('heading', { level: 1, name: 'Outside' })
      ).toBeTruthy()
      // Outside: no composer, not even a disabled one (D166)
      expect(composerField()).toBeNull()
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

    it.each<[string, boolean | undefined]>([
      ['space.public', true],
      ['space.private', false],
      ['space.private', undefined]
    ])(
      'says it is %s on its card, open to all: %s',
      async (kind, isOpenToAll) => {
        renderPane({
          room: channel({ isSpace: true, name: 'Team', isOpenToAll }),
          info: anInfo({ name: 'Team' })
        })

        await screen.findByTestId('space-open-info')
        expect(screen.getByText(kind)).toBeTruthy()
      }
    )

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

    it('says when an empty broadcast channel was created', async () => {
      const createdAt = Date.UTC(2026, 9, 5)
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50, createdAt }),
        info: anInfo()
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText(formatShortDate(createdAt))).toBeTruthy()
    })

    it('greets a direct chat in the clear not in the list yet, before its permissions are read', async () => {
      renderPane({ info: directInfo, memberIds: [ME, PEER] })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congratsClear')).toBeTruthy()
      expect(within(card).queryByText('header.congratsEncrypted')).toBeNull()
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

    it('takes the caret when the room was picked to write in it (D509)', async () => {
      mockLocationState = { compose: true }
      renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })

      await waitFor(() => {
        expect(document.activeElement).toBe(composerField())
      })
    })

    it('leaves the caret where it is when the room was only opened', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })

      await waitFor(() => {
        expect(composerField()).toBeTruthy()
      })
      await pane.settled()
      expect(document.activeElement).not.toBe(composerField())
    })

    it.each<[string, Partial<Room>, boolean]>([
      ['a room in the clear', {}, true],
      [
        'an encrypted room its owner opened to it',
        { isEncrypted: true, scribeOn: true },
        true
      ],
      ['an encrypted room', { isEncrypted: true }, false]
    ])('offers the Scribe in %s: %s (D215)', async (_, over, isOffered) => {
      const pane = renderPane({
        room: channel(over),
        info: anInfo(),
        messages: [aMessage()],
        hasScribe: true
      })
      typeInto(
        await screen.findByRole('textbox', { name: 'chat.composer' }),
        'a draft'
      )
      await pane.settled()

      expect(
        screen.queryByRole('button', { name: 'scribe.label' }) !== null
      ).toBe(isOffered)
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

    it('shows the other person as a deactivated user in the header: a ghost and « Discussion with … »', async () => {
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      await screen.findByTestId('user-unavailable')
      const header = within(screen.getByTestId('pane-header'))
      expect(header.getByTestId('ghost-avatar')).toBeTruthy()
      expect(
        header.getByRole('heading', {
          level: 1,
          name: 'rooms.discussionWith {"name":"Peer"}'
        })
      ).toBeTruthy()
    })

    it('keeps the name and the avatar of a direct chat whose other person is here', async () => {
      renderPane(DIRECT)

      await opened('Peer')
      const header = within(screen.getByTestId('pane-header'))
      expect(header.queryByTestId('ghost-avatar')).toBeNull()
      expect(
        header.getByRole('heading', { level: 1, name: 'Peer' })
      ).toBeTruthy()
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

    describe('« is typing » for the others', () => {
      const typingSent = (repository: InMemoryChatRepository): boolean[] =>
        repository.typingNotices
          .filter(notice => notice.roomId === ROOM)
          .map(notice => notice.isTyping)

      it('tells the room while the user writes, and stops once the draft is emptied', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        const field = await screen.findByRole('textbox', {
          name: 'chat.composer'
        })

        typeInto(field, 'hel')
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })
        typeInto(field, '  ')

        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(false)
        })
      })

      it('stops once the message is sent', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        typeInto(
          await screen.findByRole('textbox', { name: 'chat.composer' }),
          'hello'
        )
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })

        fireEvent.click(await screen.findByTestId('composer-send'))

        await waitFor(() => {
          expect(repository.sentMessages.map(sent => sent.text)).toEqual([
            'hello'
          ])
        })
        expect(typingSent(repository).at(-1)).toBe(false)
      })

      it('stops when the user leaves the room', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        typeInto(
          await screen.findByRole('textbox', { name: 'chat.composer' }),
          'hello'
        )
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })

        cleanup()

        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(false)
        })
      })
    })

    it('gives back an unknown « / » command to be corrected (D27)', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })

      typeInto(field, '/nope')
      fireEvent.click(await screen.findByTestId('composer-send'))

      expect(await screen.findByTestId('composer-problem')).toBeTruthy()
      await waitFor(() => {
        expect(
          screen.getByRole('textbox', { name: 'chat.composer' }).textContent
        ).toBe('/nope')
      })
      expect(repository.sentMessages).toEqual([])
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

  describe('a voice message', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'mediaDevices')
      Reflect.deleteProperty(globalThis, 'MediaRecorder')
    })

    it('shows the recording bar in place of the composer, and gives the composer back on cancel', async () => {
      class Recorder {
        static isTypeSupported = (): boolean => true
        mimeType = 'audio/webm'
        stream = { getTracks: (): unknown[] => [] }
        addEventListener = (): void => undefined
        start = (): void => undefined
        stop = (): void => undefined
      }
      Object.defineProperty(globalThis, 'MediaRecorder', {
        value: Recorder,
        configurable: true
      })
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: () => Promise.resolve({}) },
        configurable: true
      })
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })

      fireEvent.click(
        await screen.findByRole('button', { name: 'voice.record' })
      )

      const bar = await screen.findByTestId('voice-recorder')
      expect(composerField()).toBeNull()
      fireEvent.click(within(bar).getByTestId('voice-cancel'))
      await waitFor(() => {
        expect(screen.queryByTestId('voice-recorder')).toBeNull()
      })
      expect(composerField()).toBeTruthy()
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

      it('the error that the person could not be added stays, and its Close button closes it (D374, D636)', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        const item = await within(menu).findByRole('menuitem', {
          name: ADD_PEER
        })
        // The time of the toast is counted from here
        jest.useFakeTimers()
        fireEvent.click(item)
        const wait = async (ms: number): Promise<void> => {
          await act(async () => {
            await jest.advanceTimersByTimeAsync(ms)
          })
          await act(async () => {
            await jest.advanceTimersByTimeAsync(0)
          })
        }
        await wait(300)
        expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
        await wait(60_000)
        expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
        await wait(300)
        expect(screen.queryByText(/^chat\.actionFailed/)).toBeNull()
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
            name: ADD_PEER
          })
        ).toBeNull()
      })
    })

    describe('on a large screen', () => {
      // The Contact info offers it there (InfoPanel.contactRow.spec.tsx), never
      // the conversation (asked by Clément, 2026-12-02)
      it.each([
        { who: 'someone outside the book', contacts: [] },
        {
          who: 'someone outside a book that holds another person',
          contacts: [aContact('@carol:test', 'Carol', 'c1')]
        },
        // Contact.contactId: absent for the people of the organisation, whom
        // the user never added themselves
        {
          who: 'someone of the organisation the user never added',
          contacts: [aContact(PEER, 'Peer')]
        },
        {
          who: 'someone already in the book',
          contacts: [aContact(PEER, 'Peer', 'contact-peer')]
        }
      ])('shows no banner and no menu item for $who', async ({ contacts }) => {
        const { settled } = renderPane({ ...DIRECT, contacts })

        const menu = await openHeaderMenu()
        // The pane alone has no reason left to read the book here: waits
        // for it only if it is read
        await settled(false)
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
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

    it('offers no older messages once the whole history is read', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ text: 'all there is' })]
      })

      expect(await screen.findByText('all there is')).toBeTruthy()
      await pane.settled()
      expect(screen.queryByRole('button', { name: 'chat.older' })).toBeNull()
    })

    describe('a reader gone up from the latest messages', () => {
      const scrollUp = (): void => {
        const timeline = screen.getByRole('log', { name: 'chat.timeline' })
        timeline.scrollTop = 0
        fireEvent.scroll(timeline)
      }

      it('has no way down while at the latest', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ text: 'latest' })]
        })

        expect(await screen.findByText('latest')).toBeTruthy()
        await pane.settled()
        expect(
          screen.queryByRole('button', { name: 'chat.jumpToLatest' })
        ).toBeNull()
      })

      it('offers to go back down to the latest', async () => {
        const { analytics } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ text: 'latest' })]
        })
        await screen.findByText('latest')

        scrollUp()
        fireEvent.click(
          await screen.findByRole('button', { name: 'chat.jumpToLatest' })
        )

        expect(analytics.events).toContainEqual({
          name: 'latest_messages_shown',
          roomId: ROOM,
          count: 0,
          input: 'pointer'
        })
      })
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

    describe('the match the bar points at, after about two seconds (#1203)', () => {
      beforeEach(() => {
        jest.useFakeTimers({ advanceTimers: true })
      })
      afterEach(() => {
        jest.useRealTimers()
      })
      const found = [
        aMessage({ id: '$1', text: 'first hit', sentAt: 1 }),
        aMessage({ id: '$2', text: 'second hit', sentAt: 2 }),
        aMessage({ id: '$3', text: 'third hit', sentAt: 3 })
      ]
      const isMarked = (text: string): boolean =>
        screen
          .getByText(text)
          .closest('[data-message]')
          ?.hasAttribute('data-highlighted') === true
      const after = async (ms: number): Promise<void> => {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ms)
        })
      }

      it('stays highlighted while the bar points at it', async () => {
        mockAddress = 'q=cat&event=%242'
        setRoomSearchMatches(ME, ROOM, matches)
        renderPane(
          { room: channel(), info: anInfo(), messages: found },
          { focusEventId: '$2' }
        )
        await screen.findByText('second hit')
        expect(isMarked('second hit')).toBe(true)

        await after(2600)

        expect(screen.getByTestId('search-match-bar')).toBeTruthy()
        expect(isMarked('second hit')).toBe(true)
      })

      it('moves to the next match, which stays highlighted too', async () => {
        mockAddress = 'q=cat&event=%242'
        setRoomSearchMatches(ME, ROOM, matches)
        const pane = renderPane(
          { room: channel(), info: anInfo(), messages: found },
          { focusEventId: '$2' }
        )
        await screen.findByText('second hit')
        await after(2600)

        fireEvent.click(screen.getByTestId('search-match-newer'))
        pane.follow('$3')
        await after(2600)

        expect(isMarked('third hit')).toBe(true)
        expect(isMarked('second hit')).toBe(false)
      })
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

  describe('a call of the room', () => {
    afterEach(() => {
      // Where the call shows outlives a test
      act(() => {
        expandCall()
      })
    })

    /** The message that opens the thread of a call started now (D105). */
    const callRoot = (overrides: Partial<Message> = {}): Message =>
      aMessage({
        id: '$call',
        text: 'Meeting started',
        isCallThreadRoot: true,
        sentAt: Date.now(),
        ...overrides
      })
    const said = aMessage({ id: '$said', text: 'Standup at ten', sentAt: 1 })

    /** A channel in a call, the user in it; its thread holds `reply`. */
    async function inCall(
      seed: Seed = {},
      props: PaneProps = {}
    ): Promise<Pane> {
      const pane = renderPane(
        {
          room: channel(),
          info: anInfo(),
          messages: [said, callRoot()],
          hasCalls: true,
          ...seed
        },
        props
      )
      pane.repository.seedThread('$call', [
        callRoot(),
        aMessage({ id: '$reply', text: 'Can you hear me', sentAt: Date.now() })
      ])
      await opened(seed.info?.name ?? 'General')
      await pane.joinCall()
      await screen.findByTestId('leave-call')
      return pane
    }

    const channelTimeline = (): HTMLElement | null =>
      screen.queryByRole('log', { name: 'chat.timeline' })

    describe('in a channel', () => {
      it('puts its chat in a thread of its own, the channel put away', async () => {
        await inCall()

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(await screen.findByText('Can you hear me')).toBeTruthy()
        expect(
          screen.getByRole('button', { name: 'call.showChannel' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
      })

      it('shows the channel a press away, and the thread again', async () => {
        const { analytics } = await inCall()

        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )

        expect(
          await screen.findByRole('log', { name: 'chat.timeline' })
        ).toBeTruthy()
        expect(screen.getByText('Standup at ten')).toBeTruthy()
        expect(
          screen.queryByRole('heading', { name: 'call.thread' })
        ).toBeNull()
        expect(screen.queryByText('Can you hear me')).toBeNull()
        expect(analytics.events).toContainEqual({
          name: 'call_channel_shown',
          roomId: ROOM,
          isShown: true,
          input: 'pointer'
        })

        fireEvent.click(screen.getByRole('button', { name: 'call.showThread' }))

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
        expect(analytics.events).toContainEqual({
          name: 'call_channel_shown',
          roomId: ROOM,
          isShown: false,
          input: 'pointer'
        })
      })

      it('shows the thread of a new call, even after the user chose the channel', async () => {
        const pane = await inCall()
        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )
        await screen.findByRole('button', { name: 'call.showThread' })

        // A minute later, another call thread opens (outside the race)
        const next = callRoot({ id: '$next', sentAt: Date.now() + 60_000 })
        pane.repository.seedThread('$next', [next])
        await pane.receive([
          said,
          callRoot({ sentAt: Date.now() - 60_000 }),
          next
        ])

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(
          screen.getByRole('button', { name: 'call.showChannel' })
        ).toBeTruthy()
      })

      it('keeps the channel when the call has no thread yet', async () => {
        await inCall({ messages: [said] })

        expect(await screen.findByText('Standup at ten')).toBeTruthy()
        expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      })

      it('keeps the channel when its call thread is of an old call', async () => {
        await inCall({
          messages: [said, callRoot({ sentAt: Date.now() - 13 * 3_600_000 })]
        })

        expect(await screen.findByText('Standup at ten')).toBeTruthy()
        expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      })

      it('inside Twake Space, has its thread too', async () => {
        const pane = renderPane(
          {
            room: channel(),
            info: anInfo(),
            messages: [said, callRoot()],
            hasCalls: true
          },
          { isEmbedded: true }
        )
        await opened()
        await pane.joinCall()

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
      })
    })

    describe('a thread opened from the channel shown beside the call (#962)', () => {
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({
          threadId: '$lunch',
          replyCount: 1,
          lastReply: {
            senderId: '@a:t',
            senderName: 'A',
            text: 'Pizza at noon',
            sentAt: 3
          }
        })
      })
      // The card under the root « Lunch plans » (D800: it no longer shows the last reply)
      const lunchCard = (): HTMLElement => {
        const root = screen
          .getAllByTestId('message')
          .find(each => each.textContent.includes('Lunch plans'))
        if (!root) throw new Error('no message « Lunch plans »')
        return within(root).getByTestId('thread-card')
      }
      const inChannelView = async (
        onOpenThread = jest.fn()
      ): Promise<{ pane: Pane; onOpenThread: jest.Mock }> => {
        const pane = await inCall(
          { messages: [said, lunch, callRoot()] },
          { onOpenThread }
        )
        pane.repository.seedThread('$lunch', [
          lunch,
          aMessage({ id: '$pizza', text: 'Pizza at noon', sentAt: 3 })
        ])
        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )
        await screen.findByRole('log', { name: 'chat.timeline' })
        return { pane, onOpenThread }
      }

      it('shows the thread in the column of the call, not in a floating window', async () => {
        const { onOpenThread } = await inChannelView()

        fireEvent.click(lunchCard())

        const replies = await screen.findByRole('log', {
          name: 'chat.threadTimeline'
        })
        expect(await within(replies).findByText('Pizza at noon')).toBeTruthy()
        expect(onOpenThread).not.toHaveBeenCalled()
      })

      it('offers a Back button in place of the channel', async () => {
        await inChannelView()

        fireEvent.click(lunchCard())

        expect(
          await screen.findByRole('button', { name: 'common.back' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
      })

      it('goes back to the channel with Back', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        fireEvent.click(
          await screen.findByRole('button', { name: 'common.back' })
        )

        expect(
          await screen.findByRole('log', { name: 'chat.timeline' })
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
        // The card of the thread is under its root again
        expect(lunchCard()).toBeTruthy()
      })

      it('goes back to the thread of the call from the toggle', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        fireEvent.click(screen.getByRole('button', { name: 'call.showThread' }))

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
      })

      // Review of #962: a call joined again starts as any join does, with its
      // thread (D105), not on the thread opened during the previous one
      it('joined again after the call ended, shows the call thread, not the thread opened before', async () => {
        const { pane } = await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        fireEvent.click(screen.getByTestId('leave-call'))
        await waitFor(() => {
          expect(screen.queryByTestId('leave-call')).toBeNull()
        })
        await pane.joinCall()
        await screen.findByTestId('leave-call')

        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(await screen.findByText('Can you hear me')).toBeTruthy()
      })

      // D509: a thread opened with a mouse puts the caret in its reply field
      it('puts the caret in the reply field of the thread opened beside the call', async () => {
        await inChannelView()

        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        await waitFor(() => {
          expect(document.activeElement).toBe(
            screen.getByRole('textbox', { name: 'chat.replyInThread' })
          )
        })
      })

      it('gives the focus back to the channel with Back, never to the page', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        // A press focuses the button first, as a browser does
        const back = await screen.findByRole('button', { name: 'common.back' })
        act(() => {
          back.focus()
        })
        fireEvent.click(back)
        const timeline = await screen.findByRole('log', {
          name: 'chat.timeline'
        })

        await waitFor(() => {
          expect(document.activeElement).not.toBe(document.body)
        })
        const focused = document.activeElement
        const inChannel =
          focused === screen.getByRole('button', { name: 'call.showThread' }) ||
          focused === composerField() ||
          timeline.contains(focused)
        expect(inChannel).toBe(true)
      })

      describe('Escape (D762)', () => {
        const backButton = (): HTMLElement | null =>
          screen.queryByRole('button', { name: 'common.back' })
        const inLunchThread = async (): Promise<void> => {
          await inChannelView()
          fireEvent.click(lunchCard())
          await screen.findByRole('button', { name: 'common.back' })
          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })
        }

        it('goes back to the channel from the thread, as Back does', async () => {
          await inLunchThread()

          pressEscape()

          expect(
            await screen.findByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(backButton()).toBeNull()
        })

        it('closes the menu of a reply first, then goes back to the channel', async () => {
          await inLunchThread()
          const replies = screen.getByRole('log', {
            name: 'chat.threadTimeline'
          })
          await within(replies).findByText('Pizza at noon')
          const pizza = within(replies)
            .getAllByTestId('message')
            .find(each => each.textContent.includes('Pizza at noon'))
          if (!pizza) throw new Error('no reply « Pizza at noon »')
          fireEvent.click(
            within(pizza).getByRole('button', { name: 'chat.actions' })
          )
          const menu = await screen.findByRole('menu')
          act(() => {
            within(menu).getAllByRole('menuitem')[0]?.focus()
          })

          pressEscape()

          await waitFor(() => {
            expect(screen.queryByRole('menu')).toBeNull()
          })
          // One press, one thing: the thread is still there
          expect(backButton()).not.toBeNull()
          expect(channelTimeline()).toBeNull()

          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })
          pressEscape()

          expect(
            await screen.findByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(backButton()).toBeNull()
        })

        it('leaves the channel beside the call as it is when no thread is open', async () => {
          await inChannelView()
          act(() => {
            screen.getByRole('log', { name: 'chat.timeline' }).focus()
          })

          pressEscape()

          expect(
            screen.getByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(
            screen.queryByRole('heading', { name: 'call.thread' })
          ).toBeNull()
        })

        it('leaves the thread of the call as it is', async () => {
          await inCall()
          await screen.findByRole('heading', { name: 'call.thread' })
          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })

          pressEscape()

          expect(
            screen.getByRole('heading', { name: 'call.thread' })
          ).toBeTruthy()
          expect(channelTimeline()).toBeNull()
        })
      })

      // « Back returns to the channel where the reader left it » (Dxxx of
      // #962). jsdom lays nothing out, so the scroll cannot be measured (the
      // toggle of the call thread, which keeps the place in a browser, also
      // lands at 0 here): the place kept for the channel is read where the
      // app keeps it. Back, pressed while the channel is put away, must not
      // write over the place noted when the thread opened
      it('keeps the place noted when the thread opened, not one read at Back', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })
        // Where the reader was, as the opening of the thread noted it
        const noted = { messageId: '$lunch', offset: 40 }
        savePosition(ROOM, noted)

        fireEvent.click(screen.getByRole('button', { name: 'common.back' }))
        await screen.findByRole('log', { name: 'chat.timeline' })

        expect(savedPosition(ROOM)).toEqual(noted)
      })
    })

    it('opens a thread in its floating window outside a call, as before', async () => {
      const onOpenThread = jest.fn()
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({ threadId: '$lunch' })
      })
      renderPane(
        { room: channel(), info: anInfo(), messages: [said, lunch] },
        { onOpenThread }
      )
      await opened()

      fireEvent.click(await screen.findByTestId('thread-card'))

      expect(onOpenThread).toHaveBeenCalledWith('$lunch')
      expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
    })

    it('opens a thread in its floating window in the call of a direct room, as before', async () => {
      const onOpenThread = jest.fn()
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({ threadId: '$lunch' })
      })
      await inCall({ ...DIRECT, messages: [said, lunch] }, { onOpenThread })

      fireEvent.click(await screen.findByTestId('thread-card'))

      expect(onOpenThread).toHaveBeenCalledWith('$lunch')
    })

    it('keeps the conversation of a direct call, never a thread', async () => {
      await inCall({ ...DIRECT, messages: [said, callRoot()] })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('keeps the conversation of a voice room, never a thread', async () => {
      await inCall({ room: channel({ isVoice: true }) })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('keeps the conversation where the user may not post', async () => {
      await inCall({ room: channel({ postPowerLevel: 50 }) })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('shows no call thread to a user who is not in the call', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [said, callRoot()],
        hasCalls: true
      })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      expect(screen.queryByTestId('leave-call')).toBeNull()
    })

    it('goes to a window of its own on request, the room as without a call', async () => {
      const { analytics } = await inCall()

      fireEvent.click(screen.getByTestId('call-detach'))

      await waitFor(() => {
        expect(screen.queryByTestId('leave-call')).toBeNull()
      })
      expect(screen.getByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      expect(analytics.events).toContainEqual({
        name: 'call_window_changed',
        roomId: ROOM,
        change: 'detached',
        input: 'pointer'
      })
    })

    it('stays in its place inside Twake Space, which draws the call (D91)', async () => {
      const pane = renderPane(
        { room: channel(), info: anInfo(), messages: [said], hasCalls: true },
        { isEmbedded: true }
      )
      await opened()
      await pane.joinCall()

      expect(await screen.findByTestId('leave-call')).toBeTruthy()
      expect(screen.queryByTestId('call-detach')).toBeNull()
    })

    // In a meeting the band of the pinned messages is not needed (Clément,
    // 2026-11-25): none while the user is in the call of the room, the band
    // as before outside it.
    describe('the band of its pinned messages', () => {
      /** « Pinned message », then its text (D851: words joined by commas). */
      const PINNED_BAND = /^chat\.pinned, (.+, )?Standup at ten$/
      const pinnedBand = (): HTMLElement | null =>
        screen.queryByRole('button', { name: PINNED_BAND })

      it.each([
        ['a channel', { room: channel(), info: anInfo() }],
        ['a direct message', DIRECT]
      ] as const)(
        'shows above %s while the user is not in its call',
        async (_kind, seed) => {
          renderPane({
            ...seed,
            messages: [said],
            pinnedIds: ['$said'],
            hasCalls: true
          })

          expect(
            await screen.findByRole('button', { name: PINNED_BAND })
          ).toBeTruthy()
        }
      )

      it.each([
        ['a channel', { room: channel(), info: anInfo() }, 'General'],
        ['a direct message', DIRECT, 'Peer']
      ] as const)(
        'goes away above %s once the user is in its call',
        async (_kind, seed, name) => {
          const pane = renderPane({
            ...seed,
            messages: [said],
            pinnedIds: ['$said'],
            hasCalls: true
          })
          await opened(name)
          await screen.findByRole('button', { name: PINNED_BAND })

          await pane.joinCall()
          await screen.findByTestId('leave-call')

          expect(pinnedBand()).toBeNull()
        }
      )

      it('shows again once the user left the call', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [said],
          pinnedIds: ['$said'],
          hasCalls: true
        })
        await opened()
        await screen.findByRole('button', { name: PINNED_BAND })
        await pane.joinCall()

        fireEvent.click(await screen.findByTestId('leave-call'))

        await waitFor(() => {
          expect(screen.queryByTestId('leave-call')).toBeNull()
        })
        expect(
          await screen.findByRole('button', { name: PINNED_BAND })
        ).toBeTruthy()
      })
    })
  })

  describe('the message a link leads to', () => {
    // jsdom has no pointer events: a press is a mouse event of that name
    const hadPointerEvent = 'PointerEvent' in window
    beforeAll(() => {
      if (!hadPointerEvent) {
        Object.assign(window, { PointerEvent: class extends MouseEvent {} })
      }
    })
    afterAll(() => {
      if (!hadPointerEvent) Reflect.deleteProperty(window, 'PointerEvent')
    })

    const linked = aMessage({ id: '$2', text: 'the linked one', sentAt: 2 })
    const seed: Seed = {
      room: channel(),
      info: anInfo(),
      messages: [aMessage({ id: '$1', sentAt: 1 }), linked]
    }
    /** The bubble of the linked message shows highlighted. */
    const isHighlighted = async (): Promise<boolean> =>
      (await screen.findByText('the linked one'))
        .closest('[data-message]')
        ?.hasAttribute('data-highlighted') === true

    it('is highlighted', async () => {
      renderPane(seed, { focusEventId: '$2' })

      expect(await isHighlighted()).toBe(true)
    })

    it('is not highlighted without a link', async () => {
      renderPane(seed)

      expect(await isHighlighted()).toBe(false)
    })

    it('stays highlighted once the link has left the address', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()

      pane.follow(null)

      expect(await isHighlighted()).toBe(true)
    })

    it('is no longer highlighted after the next press in the conversation', async () => {
      renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()

      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))

      await waitFor(async () => {
        expect(await isHighlighted()).toBe(false)
      })
    })

    it('is no longer highlighted after a press, the link gone from the address', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()
      pane.follow(null)

      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))

      await waitFor(async () => {
        expect(await isHighlighted()).toBe(false)
      })
    })

    describe('after about two seconds (#1203)', () => {
      beforeEach(() => {
        jest.useFakeTimers({ advanceTimers: true })
      })
      afterEach(() => {
        jest.useRealTimers()
      })
      const after = async (ms: number): Promise<void> => {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ms)
        })
      }

      it('is still highlighted before two seconds', async () => {
        renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)

        await after(1500)

        expect(await isHighlighted()).toBe(true)
      })

      it('is no longer highlighted after two seconds, the link still in the address', async () => {
        renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)

        await after(2600)

        expect(await isHighlighted()).toBe(false)
      })

      it('is no longer highlighted after two seconds, the link gone from the address', async () => {
        const pane = renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)
        pane.follow(null)

        await after(2600)

        expect(await isHighlighted()).toBe(false)
      })
    })

    it('is highlighted again when a new link leads to it', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()
      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))
      pane.follow(null)

      pane.follow('$2')

      expect(await isHighlighted()).toBe(true)
    })
  })

  describe('what a screen reader hears', () => {
    /** What the live regions of the pane say now. */
    const heard = (): string =>
      screen
        .getAllByRole('status')
        .map(region => region.textContent)
        .join('')

    const first = aMessage({ id: '$1', text: 'hello', sentAt: 1 })
    const news = aMessage({
      id: '$2',
      senderName: 'Peer',
      text: 'are you there',
      sentAt: 2
    })

    async function openedOn(messages: readonly Message[]): Promise<Pane> {
      const pane = renderPane({ room: channel(), info: anInfo(), messages })
      await opened()
      await pane.settled()
      return pane
    }

    it('hears nothing of the room as it opens', async () => {
      await openedOn([first])

      expect(await screen.findByText('hello')).toBeTruthy()
      expect(heard()).toBe('')
    })

    it('hears nothing of the history that comes after the room showed empty', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        isTimelinePending: true
      })
      await opened()
      expect(screen.queryByText('hello')).toBeNull()

      await pane.receive([first, news])

      expect(await screen.findByText('are you there')).toBeTruthy()
      await pane.settled()
      expect(heard()).toBe('')
    })

    describe('a room whose view comes after it showed', () => {
      const history = aMessage({
        id: '$1',
        senderName: 'Peer',
        text: 'hello',
        sentAt: 1
      })

      /** The user is now in the room: its view comes, with its history. */
      async function viewComes(pane: Pane): Promise<void> {
        pane.repository.fetchRoomInfo = () => Promise.resolve(anInfo())
        await pane.receive([history])
        expect(await screen.findByText('hello')).toBeTruthy()
        await pane.settled()
      }

      it('hears nothing of the history of a public room the user joins from its preview', async () => {
        const pane = renderPane({ isPublicOutside: true, messages: [history] })
        expect(await screen.findByTestId('room-unavailable')).toBeTruthy()
        await pane.settled()

        await viewComes(pane)

        expect(heard()).toBe('')
        await pane.receive([history, news])
        await waitFor(() => {
          expect(heard()).toBe('Peer: are you there')
        })
      })

      it('hears nothing of the history of a room that came after the sync settled without it', async () => {
        jest.useFakeTimers()
        let pane: Pane
        try {
          pane = renderPane({ messages: [history] })
          await act(() => jest.advanceTimersByTimeAsync(4100))
          expect(screen.getByTestId('room-unavailable')).toBeTruthy()
        } finally {
          jest.useRealTimers()
        }

        await viewComes(pane)

        expect(heard()).toBe('')
        await pane.receive([history, news])
        await waitFor(() => {
          expect(heard()).toBe('Peer: are you there')
        })
      })
    })

    it('hears a new message of someone else, with its author', async () => {
      const pane = await openedOn([first])

      await pane.receive([first, news])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears the first message of a room that opened empty', async () => {
      const pane = await openedOn([])

      // Sent after the room opened (D595)
      await pane.receive([{ ...news, sentAt: Date.now() }])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears nothing of the history that comes after the room showed empty, its view read', async () => {
      const pane = await openedOn([])
      expect(await screen.findByTestId('empty-conversation')).toBeTruthy()
      const openedAt = Date.now()
      const history = [
        aMessage({
          id: '$old',
          senderName: 'Peer',
          text: 'last week',
          sentAt: openedAt - 7 * 24 * 60 * 60_000
        }),
        aMessage({
          id: '$older',
          senderName: 'Peer',
          text: 'a while ago',
          sentAt: openedAt - 10 * 60_000
        })
      ]

      // The history of the room comes late, by its own subscription
      await pane.receive(history)

      expect(await screen.findByText('a while ago')).toBeTruthy()
      await pane.settled()
      expect(heard()).toBe('')

      await pane.receive([...history, { ...news, sentAt: Date.now() }])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears nothing of a message of the user', async () => {
      const pane = await openedOn([first])

      await pane.receive([first, { ...news, isOwn: true, senderId: ME }])

      expect(await screen.findByText('are you there')).toBeTruthy()
      expect(heard()).toBe('')
    })

    it('hears nothing new when the last message is read again', async () => {
      const pane = await openedOn([first])
      await pane.receive([first, news])
      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })

      await pane.receive([first, { ...news, isEdited: true }])

      await pane.settled()
      expect(heard()).toBe('Peer: are you there')
    })

    it('no longer exposes a last message once it is deleted', async () => {
      const pane = await openedOn([first])
      await pane.receive([first, news])
      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })

      await pane.receive([first, { ...news, notice: 'deleted' }])

      await waitFor(() => {
        expect(heard()).toBe('')
      })
    })

    describe('loading older messages', () => {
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

      it('hears nothing of a page of older ones', async () => {
        renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ id: '$2', sentAt: 2 })],
          olderPages: [[aMessage({ id: '$1', sentAt: 1, text: 'old one' })]]
        })

        fireEvent.click(
          await screen.findByRole('button', { name: 'chat.older' })
        )

        expect(await screen.findByText('old one')).toBeTruthy()
        expect(heard()).toBe('')
      })
    })
  })

  // A pin or a link far back shows at once, by a jump to it, never by
  // paging the latest messages back to it (Clément, 2026-11-06)
  describe('a message far back', () => {
    /** Twelve pages of one message above the latest: out of reach of ten. */
    const PAGES = 12
    const pages = Array.from({ length: PAGES }, (_, page) => [
      aMessage({
        id: `$p${String(page)}`,
        sentAt: page + 1,
        text: `page ${String(page)}`
      })
    ])
    const LATEST = aMessage({ id: '$latest', sentAt: 100, text: 'latest' })

    // A list that fills the timeline: no page loads by itself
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
    // The wheel of the reader is told apart from a pointer: jsdom has none
    const hadPointerEvent = 'PointerEvent' in globalThis
    beforeAll(() => {
      if (!hadPointerEvent) {
        Object.assign(globalThis, { PointerEvent: class extends MouseEvent {} })
      }
    })
    afterAll(() => {
      if (!hadPointerEvent) Reflect.deleteProperty(globalThis, 'PointerEvent')
    })

    /**
     * The room open at its latest message, then a link to `messageId`;
     * `older`: the pages of history read back since the link.
     */
    async function jumpTo(
      messageId: string
    ): Promise<{ pane: Pane; older: jest.SpyInstance }> {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [LATEST],
        olderPages: pages
      })
      await screen.findByText('latest')
      await pane.settled()
      const older = jest.spyOn(pane.repository, 'saveOlderMessages')
      pane.follow(messageId)
      return { pane, older }
    }

    /** The reader scrolls the timeline down to its bottom. */
    const scrollDown = (): void => {
      const timeline = screen.getByRole('log', { name: 'chat.timeline' })
      timeline.scrollTop = 600
      fireEvent.wheel(timeline)
      fireEvent.scroll(timeline)
    }

    it('shows a message far back at once, in the middle of the timeline', async () => {
      const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
      const { older } = await jumpTo('$p0')

      expect(await screen.findByText('page 0')).toBeTruthy()
      await waitFor(() => {
        expect(
          shown.mock.contexts.some(
            element => (element as Element).id === 'message-$p0'
          )
        ).toBe(true)
      })
      expect(shown).toHaveBeenCalledWith({ block: 'center' })
      // Not one page of the latest read back to it
      expect(older.mock.calls.length).toBeLessThanOrEqual(1)
    })

    it('offers the way down to the latest while a message far back is shown', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      expect(
        await screen.findByRole('button', { name: 'chat.jumpToLatest' })
      ).toBeTruthy()
      expect(screen.queryByText('latest')).toBeNull()
    })

    it('goes back to the latest messages from a message far back', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      fireEvent.click(
        await screen.findByRole('button', { name: 'chat.jumpToLatest' })
      )

      expect(await screen.findByText('latest')).toBeTruthy()
      await waitFor(() => {
        expect(screen.queryByText('page 0')).toBeNull()
      })
    })

    it('brings the messages below a message far back as the reader scrolls down', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      scrollDown()

      expect(await screen.findByText('page 1')).toBeTruthy()
    })

    it('leaves the reader where they were when the page below a message far back comes', async () => {
      const { pane } = await jumpTo('$p0')
      await screen.findByText('page 0')
      await pane.settled()

      scrollDown()

      expect(await screen.findByText('page 1')).toBeTruthy()
      await pane.settled()
      // Not carried down to the new end, which would ask for the next page
      const timeline = screen.getByRole('log', { name: 'chat.timeline' })
      expect(timeline.scrollTop).toBe(600)
    })

    it('meets the latest messages scrolling down, and no longer offers the way down', async () => {
      const { pane } = await jumpTo(`$p${String(PAGES - 1)}`)
      await screen.findByText(`page ${String(PAGES - 1)}`)

      scrollDown()

      expect(await screen.findByText('latest')).toBeTruthy()
      await pane.settled()
      scrollDown()
      await waitFor(() => {
        expect(
          screen.queryByRole('button', { name: 'chat.jumpToLatest' })
        ).toBeNull()
      })
      expect(screen.getByText(`page ${String(PAGES - 1)}`)).toBeTruthy()
    })

    it('stays on the latest messages for a message it cannot find', async () => {
      const { pane, older } = await jumpTo('$gone')

      await pane.settled()

      expect(screen.getByText('latest')).toBeTruthy()
      expect(older).not.toHaveBeenCalled()
      expect(
        screen.queryByRole('button', { name: 'chat.jumpToLatest' })
      ).toBeNull()
    })
  })

  // During a call, people write in its channel while the user is away: each
  // return to it mounted every message held since the page loaded, slower
  // and slower until a reload (2026-11-09). A room opens on its latest page,
  // as after a reload, and shows more from memory as the reader goes up
  describe('a room with many messages held in memory', () => {
    /** One page of the conversation: what a room shows as it opens. */
    const PAGE = 50
    // Hundreds of bubbles mount in jsdom while the bug is there
    const SLOW = 30_000
    /** `count` messages of Peer, `m0` the oldest, a minute apart. */
    const held = (count: number, from = 0): Message[] =>
      Array.from({ length: count }, (_, offset) => {
        const index = from + offset
        return aMessage({
          id: `$m${String(index)}`,
          senderId: PEER,
          senderName: 'Peer',
          text: `m${String(index)}`,
          sentAt: 10_000_000 + index * 60_000
        })
      })
    /** The bubbles the conversation mounted. */
    const bubbles = (): number =>
      document.querySelectorAll('[data-message]').length
    const shows = (text: string): boolean => screen.queryByText(text) !== null
    // « Load earlier » by its text: a role query over hundreds of bubbles
    // takes minutes in jsdom
    const earlierButton = (): HTMLElement | null =>
      screen.queryByText('chat.older')?.closest('button') ?? null
    const loadEarlier = async (): Promise<void> => {
      fireEvent.click(await screen.findByText('chat.older'))
    }
    /** The room open on its latest message, every read answered. */
    /** The room, read after the sync, nothing unread unless the seed says so. */
    function renderHolding(seed: Seed, props: PaneProps = {}): Pane {
      const lastId = seed.messages?.at(-1)?.id ?? null
      const readStates: readonly RoomReadState[] = [
        {
          roomId: ROOM,
          main: { unreadCount: 0, mentionCount: 0, latestEventId: lastId },
          threads: []
        }
      ]
      return renderPane(
        { room: channel(), info: anInfo(), readStates, ...seed },
        props
      )
    }
    async function openHolding(
      seed: Seed,
      props: PaneProps = {}
    ): Promise<Pane> {
      const pane = renderHolding(seed, props)
      await screen.findByText(seed.messages?.at(-1)?.text ?? '')
      await pane.settled()
      return pane
    }

    // A first page that fills the timeline: no older page loads by itself
    beforeEach(() => {
      jest
        .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
        .mockReturnValue(1000)
      jest
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockReturnValue(400)
      // Never left: the room opens at its bottom
      savePosition(ROOM, 'bottom')
      // jsdom has no layout: nothing covers the timeline
      document.elementFromPoint = () => null
    })
    afterEach(() => {
      jest.restoreAllMocks()
      savePosition(ROOM, 'bottom')
    })

    it(
      'opens on its latest page only, as after a reload',
      async () => {
        await openHolding({ messages: held(200) })

        expect(shows('m199')).toBe(true)
        expect(shows('m150')).toBe(true)
        expect(shows('m149')).toBe(false)
        expect(bubbles()).toBe(PAGE)
      },
      SLOW
    )

    it(
      'shows no room line older than the first message shown',
      async () => {
        const lateJoin: RoomEvent = {
          id: '$late-join',
          at: 10_000_000 + 180 * 60_000 + 30_000,
          kind: 'joined',
          actorId: PEER,
          actorName: 'Peer',
          targetId: PEER,
          targetName: 'Peer'
        }
        await openHolding({
          messages: held(200),
          events: [...ROOM_EVENTS, lateJoin]
        })

        // « Peer created », « Me joined » lie above the page: only the join
        // among the messages shown is there
        expect(screen.getAllByTestId('room-line')).toHaveLength(1)
        expect(screen.queryByText(/^roomLine\.created/)).toBeNull()
      },
      SLOW
    )

    it(
      'offers « Load earlier » while messages are held above, though the server has no more',
      async () => {
        await openHolding({
          messages: held(200),
          info: anInfo({ predecessor: '!old:test' })
        })

        expect(
          (await screen.findByText('chat.older')).closest('button')
        ).not.toBeNull()
        // Not the start of the history yet: no link to the older room
        expect(screen.queryByTestId('room-predecessor')).toBeNull()
      },
      SLOW
    )

    it(
      'shows the next page held in memory on « Load earlier », without asking the server',
      async () => {
        const pane = await openHolding({
          messages: held(200),
          olderPages: [[aMessage({ id: '$server', text: 'from the server' })]]
        })
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')

        await loadEarlier()

        expect(await screen.findByText('m100')).toBeTruthy()
        expect(shows('m99')).toBe(false)
        expect(bubbles()).toBe(2 * PAGE)
        expect(older).not.toHaveBeenCalled()
      },
      SLOW
    )

    it(
      'asks the server for older messages only once every message held is shown',
      async () => {
        const pane = await openHolding({
          messages: held(100),
          olderPages: [[aMessage({ id: '$server', text: 'from the server' })]]
        })
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')

        await loadEarlier()
        expect(await screen.findByText('m0')).toBeTruthy()
        await pane.settled()
        expect(older).not.toHaveBeenCalled()

        await loadEarlier()
        expect(await screen.findByText('from the server')).toBeTruthy()
        expect(older).toHaveBeenCalledTimes(1)
      },
      SLOW
    )

    it(
      'offers no « Load earlier » once every message held is shown and the server has no more',
      async () => {
        const pane = await openHolding({ messages: held(80) })

        await loadEarlier()
        expect(await screen.findByText('m0')).toBeTruthy()
        await pane.settled()

        expect(earlierButton()).toBeNull()
      },
      SLOW
    )

    it(
      'keeps the earlier messages shown as new ones arrive',
      async () => {
        const pane = await openHolding({ messages: held(200) })

        await pane.receive(held(210))

        expect(await screen.findByText('m209')).toBeTruthy()
        // Appended under what was shown: nothing goes at the top
        expect(shows('m150')).toBe(true)
        expect(shows('m149')).toBe(false)
        expect(bubbles()).toBe(PAGE + 10)
      },
      SLOW
    )

    it(
      'keeps what « Load earlier » showed as new ones arrive',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        await loadEarlier()
        await screen.findByText('m100')

        await pane.receive(held(205))

        expect(await screen.findByText('m204')).toBeTruthy()
        expect(shows('m100')).toBe(true)
        expect(bubbles()).toBe(2 * PAGE + 5)
      },
      SLOW
    )

    it(
      'opens again on the latest page when the user comes back to the room',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        await loadEarlier()
        await screen.findByText('m100')

        pane.reopen()

        expect(await screen.findByText('m199')).toBeTruthy()
        await pane.settled()
        expect(shows('m100')).toBe(false)
        expect(bubbles()).toBe(PAGE)
      },
      SLOW
    )

    it(
      'reaches back to the first unread message, under its « New messages » separator',
      async () => {
        await openHolding({
          messages: held(200),
          readStates: [
            {
              roomId: ROOM,
              main: {
                unreadCount: 80,
                mentionCount: 0,
                latestEventId: '$m199'
              },
              threads: []
            }
          ]
        })

        // The 80 latest are unread: the first of them is m120
        expect(await screen.findByText('chat.newMessages')).toBeTruthy()
        expect(shows('m120')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
      },
      SLOW
    )

    it(
      'reaches back to the message where the reader left the room',
      async () => {
        savePosition(ROOM, { messageId: '$m60', offset: 0 })

        await openHolding({ messages: held(200) })

        expect(shows('m60')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
      },
      SLOW
    )

    it(
      'reaches back to a linked message held in memory, without a jump',
      async () => {
        const shown = jest.spyOn(Element.prototype, 'scrollIntoView')

        await openHolding({ messages: held(200) }, { focusEventId: '$m60' })

        expect(shows('m60')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
        // Scrolled to where it is
        await waitFor(() => {
          expect(
            shown.mock.contexts.some(
              element => (element as Element).id === 'message-$m60'
            )
          ).toBe(true)
        })
        // No view far back read around it: the latest messages stay
        expect(shows('m199')).toBe(true)
      },
      SLOW
    )

    it(
      'counts the new messages below over the whole room',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        const timeline = screen.getByRole('log', { name: 'chat.timeline' })
        timeline.scrollTop = 0
        fireEvent.scroll(timeline)

        await pane.receive(held(203))

        expect(
          await screen.findByLabelText(
            'chat.jumpToLatest, chat.newBelow {"smart_count":3}'
          )
        ).toBeTruthy()
      },
      SLOW
    )

    // Images and videos above the message a room opened on take their
    // height as they load (the Timeline sees a resize): the message stays
    // where it was on screen, until the reader moves or is at the bottom
    describe('content above the message it opened on growing', () => {
      /** Where the message sits in the list, before anything grows. */
      const TOP_IN_LIST = 300
      /** The « New messages » separator just above a message, px. */
      const SEPARATOR = 30
      const GROWTH = 120
      const resizes: ResizeObserverCallback[] = []
      let grown = 0
      let watched = ''
      const timeline = (): HTMLElement =>
        screen.getByRole('log', { name: 'chat.timeline' })
      /** The distance of the message from the top of the timeline on screen. */
      const topOnScreen = (id: string): number =>
        (document.getElementById(`message-${id}`)?.getBoundingClientRect()
          .top ?? Number.NaN) - timeline().getBoundingClientRect().top
      /** Images above the message loaded: it is lower in the list. */
      const growAbove = (): void => {
        grown += GROWTH
        act(() => {
          for (const resized of resizes) {
            resized([], {} as ResizeObserver)
          }
        })
      }
      const rect = (top: number): DOMRect => ({
        top,
        bottom: top + 40,
        y: top,
        left: 0,
        right: 0,
        x: 0,
        width: 0,
        height: 40,
        toJSON: () => ({})
      })
      /** A layout of the watched message only; the list scrolls over it. */
      function layOut(id: string): void {
        watched = `message-${id}`
        jest
          .spyOn(Element.prototype, 'getBoundingClientRect')
          .mockImplementation(function (this: Element): DOMRect {
            const scrolled = this.closest('[role="log"]')?.scrollTop ?? 0
            const top = TOP_IN_LIST + grown - scrolled
            if (this.id === watched) return rect(top)
            if (
              this.getAttribute('role') === 'separator' &&
              this.nextElementSibling?.id === watched
            ) {
              return rect(top - SEPARATOR)
            }
            return rect(0)
          })
      }

      // The wheel of the reader is told apart from a pointer: jsdom has none
      const hadPointerEvent = 'PointerEvent' in globalThis
      beforeAll(() => {
        if (!hadPointerEvent) {
          Object.assign(globalThis, {
            PointerEvent: class extends MouseEvent {}
          })
        }
      })
      afterAll(() => {
        if (!hadPointerEvent) Reflect.deleteProperty(globalThis, 'PointerEvent')
      })

      let noLayout: typeof ResizeObserver
      beforeEach(() => {
        grown = 0
        resizes.length = 0
        noLayout = globalThis.ResizeObserver
        globalThis.ResizeObserver = class {
          constructor(callback: ResizeObserverCallback) {
            resizes.push(callback)
          }
          observe = (): void => undefined
          unobserve = (): void => undefined
          disconnect = (): void => undefined
        }
      })
      afterEach(() => {
        globalThis.ResizeObserver = noLayout
      })

      it(
        'keeps the message where the reader left the room in place',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')

          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })
          growAbove()
          growAbove()

          expect(topOnScreen('$m60')).toBe(40)
        },
        SLOW
      )

      it(
        'keeps the first unread message in place, under its separator',
        async () => {
          layOut('$m120')

          await openHolding({
            messages: held(200),
            readStates: [
              {
                roomId: ROOM,
                main: {
                  unreadCount: 80,
                  mentionCount: 0,
                  latestEventId: '$m199'
                },
                threads: []
              }
            ]
          })
          await waitFor(() => {
            expect(topOnScreen('$m120')).toBe(SEPARATOR)
          })
          growAbove()

          expect(topOnScreen('$m120')).toBe(SEPARATOR)
        },
        SLOW
      )

      it(
        'no longer moves the timeline once the reader scrolled by themselves',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')
          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })

          // The wheel, then the scroll it makes
          fireEvent.wheel(timeline())
          timeline().scrollTop += 50
          fireEvent.scroll(timeline())
          const scrolled = timeline().scrollTop
          growAbove()

          expect(timeline().scrollTop).toBe(scrolled)
          expect(topOnScreen('$m60')).toBe(40 - 50 + GROWTH)
        },
        SLOW
      )

      it(
        'stays at the latest messages once the reader went down to them',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')
          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })

          // Down to the end of the list (1000 high, 400 shown)
          timeline().scrollTop = 600
          fireEvent.scroll(timeline())
          growAbove()

          expect(timeline().scrollTop).toBeGreaterThanOrEqual(600)
        },
        SLOW
      )
    })

    // Every way to a message still reaches it (Clément, 2026-11-09): the
    // window widens to it from memory, and only what memory lacks is asked
    // to the server
    describe('every way to a message', () => {
      const DAY = 24 * 60 * 60 * 1000
      // Noon: each message on a day of its own
      const FIRST_DAY = Date.UTC(2026, 0, 1, 12)
      // Tens of server pages, each one rendering every bubble while the
      // bug is there
      const SLOWER = 120_000
      /** `count` messages of Peer from `from` on, one a day. */
      const daily = (count: number, from = 0): Message[] =>
        held(count, from).map((message, offset) => ({
          ...message,
          sentAt: FIRST_DAY + (from + offset) * DAY
        }))
      /** Pages of `size` messages from `from` on, oldest first, as the server keeps them. */
      const serverPages = (
        pages: number,
        size: number,
        from = 0
      ): Message[][] =>
        Array.from({ length: pages }, (_, page) =>
          daily(size, from + page * size)
        )
      /** « Go to a date » (`?date=`): the day of the message `index`. */
      const dayOf = (index: number): string =>
        new Date(FIRST_DAY + index * DAY).toISOString().slice(0, 10)
      /**
       * The room opened on `?date=`, its pages of the server counted from
       * the start; once it found its message, the address links to it, and
       * RoomsScreen hands the link to the pane.
       */
      async function goToDate(
        seed: Seed,
        date: string,
        prepare: (repository: InMemoryChatRepository) => void = () => undefined
      ): Promise<{ pane: Pane; older: jest.SpyInstance; eventId: string }> {
        mockAddress = `date=${date}`
        const pane = renderHolding({ events: ROOM_EVENTS, ...seed })
        prepare(pane.repository)
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')
        const eventId = await waitFor(
          () => {
            const found = mockAddressWrites
              .map(write => new URLSearchParams(write).get('event'))
              .find(id => id !== null)
            expect(found).toBeTruthy()
            return found ?? ''
          },
          { timeout: SLOWER }
        )
        mockAddress = `event=${eventId}`
        pane.follow(eventId)
        return { pane, older, eventId }
      }
      /** The message was scrolled to, as a link does. */
      const scrolledTo = (shown: jest.SpyInstance, id: string): boolean =>
        shown.mock.contexts.some(
          element => (element as Element).id === `message-${id}`
        )
      /** The views read around a message far back (D605). */
      const anchoredReads = (read: jest.SpyInstance): unknown[] =>
        read.mock.calls
          .map(call => (call as unknown[])[1])
          .filter(anchor => anchor !== undefined)

      it(
        '« Jump to the beginning » shows the first message, held in memory, without the server',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const { pane, older } = await goToDate(
            { messages: daily(200) },
            '1970-01-01'
          )

          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m0')).toBe(true)
          })
          // The start of the room: its creation shows above it
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      // Bug measured on chat-ng (a room of ~97 000 px of history, 2026-11-12):
      // 30 events a page in series, ~35 s with no sign, 1.5 GB of heap. The
      // server knows the first event of a room with one /messages?dir=f
      it(
        '« Jump to the beginning » of a long room asks the server once for the first message, not once a page, and ends on it',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          // 40 pages of 10 on the server, the latest 120 held
          let asked: jest.SpyInstance | undefined
          const { pane, older, eventId } = await goToDate(
            { messages: daily(120, 400), olderPages: serverPages(40, 10) },
            '1970-01-01',
            repository => {
              asked = jest.spyOn(repository, 'fetchFirstMessageId')
            }
          )

          expect(eventId).toBe('$m0')
          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m0')).toBe(true)
          })
          // No page read back at all: the server named the first message
          expect(older).not.toHaveBeenCalled()
          expect(asked).toHaveBeenCalledTimes(1)
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(earlierButton()).toBeNull()
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » reads no view far back when the first message is held already',
        async () => {
          mockAddress = 'date=1970-01-01'
          const pane = renderHolding({
            events: ROOM_EVENTS,
            messages: daily(200)
          })
          const read = jest.spyOn(pane.repository, 'fetchRoomMessages')
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()

          expect(older).not.toHaveBeenCalled()
          expect(anchoredReads(read)).toEqual([])
        },
        SLOWER
      )

      it(
        'a page of the server that fails stops « Go to a date » with an error toast, not a loop',
        async () => {
          mockAddress = `date=${dayOf(2)}`
          const pane = renderHolding({
            events: ROOM_EVENTS,
            messages: daily(120, 42),
            olderPages: serverPages(21, 2)
          })
          const older = jest
            .spyOn(pane.repository, 'saveOlderMessages')
            .mockResolvedValue({ ok: false, error: 'request_failed' })

          expect(await screen.findByRole('alert')).toBeTruthy()
          await pane.settled()
          await pane.settled()

          expect(older).toHaveBeenCalledTimes(1)
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » that cannot ask the server for the first message says so in a toast, leaves the date and does not try again',
        async () => {
          mockAddress = 'date=1970-01-01'
          const pane = renderHolding({
            events: ROOM_EVENTS,
            messages: daily(120, 400),
            olderPages: serverPages(40, 10)
          })
          const asked = jest
            .spyOn(pane.repository, 'fetchFirstMessageId')
            .mockRejectedValue(new Error('offline'))
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          expect(await screen.findByRole('alert')).toBeTruthy()
          await pane.settled()
          await pane.settled()

          // The address no longer holds the date
          expect(
            mockAddressWrites.some(
              write => !new URLSearchParams(write).has('date')
            )
          ).toBe(true)
          expect(asked).toHaveBeenCalledTimes(1)
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » when the server names no message lands on the oldest message held',
        async () => {
          const { eventId } = await goToDate(
            { messages: daily(120, 20), olderPages: serverPages(2, 10) },
            '1970-01-01',
            repository => {
              jest
                .spyOn(repository, 'fetchFirstMessageId')
                .mockResolvedValue(null)
            }
          )

          expect(eventId).toBe('$m20')
          expect(await screen.findByText('m20')).toBeTruthy()
        },
        SLOWER
      )

      it(
        'a date far back lands on its message, held in memory, without the server',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const { pane, older, eventId } = await goToDate(
            { messages: daily(200) },
            dayOf(10)
          )

          expect(eventId).toBe('$m10')
          expect(await screen.findByText('m10')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m10')).toBe(true)
          })
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      it(
        'a date far back still gets its 20 pages of the server, whatever memory holds',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          // 21 pages of 2 on the server, 120 held: the day of m2 is 20
          // pages back, past what memory holds
          const { older, eventId } = await goToDate(
            { messages: daily(120, 42), olderPages: serverPages(21, 2) },
            dayOf(2)
          )

          // The first message of that day, not one of a later day
          expect(eventId).toBe('$m2')
          expect(older).toHaveBeenCalledTimes(20)
          expect(await screen.findByText('m2')).toBeTruthy()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m2')).toBe(true)
          })
        },
        SLOWER
      )

      it(
        'a link to a message held in memory shows it at once, without a view far back',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const pane = await openHolding({ messages: held(200) })
          const read = jest.spyOn(pane.repository, 'fetchRoomMessages')
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          // A search result, a pin, a link of `?event=`
          pane.follow('$m10')

          expect(await screen.findByText('m10')).toBeTruthy()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m10')).toBe(true)
          })
          await pane.settled()
          expect(anchoredReads(read)).toEqual([])
          expect(older).not.toHaveBeenCalled()
          // The latest messages stay under it
          expect(shows('m199')).toBe(true)
        },
        SLOWER
      )

      it(
        'a link to a message not held reads the view around it, then « Jump to latest » shows the latest page only',
        async () => {
          const pane = await openHolding({
            messages: held(200, 100),
            olderPages: [held(30), held(30, 30), held(40, 60)]
          })
          const read = jest.spyOn(pane.repository, 'fetchRoomMessages')

          pane.follow('$m5')

          // The view far back of D605, as today
          expect(await screen.findByText('m5')).toBeTruthy()
          expect(anchoredReads(read)).toContain('$m5')
          fireEvent.click(await screen.findByTestId('jump-to-latest'))

          expect(await screen.findByText('m299')).toBeTruthy()
          await pane.settled()
          expect(shows('m5')).toBe(false)
          expect(shows('m250')).toBe(true)
          expect(shows('m249')).toBe(false)
          expect(bubbles()).toBe(PAGE)
        },
        SLOWER
      )

      it(
        'a message the view far back brings late is still highlighted two seconds after it shows (#1203)',
        async () => {
          jest.useFakeTimers({ advanceTimers: true })
          try {
            const pane = await openHolding({
              messages: held(200, 100),
              olderPages: [held(30), held(30, 30), held(40, 60)]
            })
            const repository = pane.repository
            const real = repository.fetchRoomMessages.bind(repository)
            // The view around the message takes 3 s to come
            jest
              .spyOn(repository, 'fetchRoomMessages')
              .mockImplementation(async (...args) => {
                if (args[1] !== undefined) {
                  await new Promise(resolve => setTimeout(resolve, 3000))
                }
                return real(...args)
              })
            const marked = (): boolean =>
              screen
                .queryByText('m5')
                ?.closest('[data-message]')
                ?.hasAttribute('data-highlighted') === true
            const after = async (ms: number): Promise<void> => {
              await act(async () => {
                await jest.advanceTimersByTimeAsync(ms)
              })
            }

            pane.follow('$m5')
            await after(3100)
            expect(await screen.findByText('m5')).toBeTruthy()
            await after(1000)

            // 1 s after it shows: the 2 s are not over
            expect(marked()).toBe(true)
            await after(2000)
            expect(marked()).toBe(false)
          } finally {
            jest.useRealTimers()
          }
        },
        SLOWER
      )

      it(
        '« Load earlier » goes on with the server once memory is shown, until the room has no older history',
        async () => {
          const pane = await openHolding({
            messages: held(100, 20),
            olderPages: [held(10), held(10, 10)],
            events: ROOM_EVENTS
          })
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          for (let click = 0; click < 6 && earlierButton(); click += 1) {
            fireEvent.click(screen.getByText('chat.older'))
            await pane.settled()
          }

          // Every page of the server read, the oldest message shown
          expect(older).toHaveBeenCalledTimes(2)
          expect(shows('m0')).toBe(true)
          expect(shows('m10')).toBe(true)
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(earlierButton()).toBeNull()
        },
        SLOWER
      )
    })
  })
})

// The toasts of the messages (D374, D636): « Link copied » goes after the one
// duration of a toast without action; a link to copy by hand stays until
// closed, with a way to close it
describe('the toasts of the messages', () => {
  const writeText = jest.fn()

  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function copyLink(): Promise<void> {
    Object.assign(navigator, { clipboard: { writeText } })
    atWidth(DESKTOP)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [aMessage({ id: '$1', text: 'hello there' })]
    })
    await screen.findByText('hello there')
    fireEvent.click(await screen.findByTestId('message-more'))
    const item = await screen.findByTestId('message-copy-link')
    // The time of the toast is counted from here
    jest.useFakeTimers()
    fireEvent.click(item)
    await wait(300)
  }

  afterEach(() => {
    jest.useRealTimers()
    writeText.mockReset()
  })

  it('a copied link says so, and goes after the one duration of a toast without action', async () => {
    writeText.mockResolvedValue(undefined)
    await copyLink()
    expect(screen.queryByText('chat.linkCopied')).not.toBe(null)
    await wait(3200)
    expect(screen.queryByText('chat.linkCopied')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('chat.linkCopied')).toBe(null)
  })

  it('a link the browser would not copy is shown to copy by hand, until closed', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    await copyLink()
    expect(screen.queryByText(/^chat\.linkToCopy/)).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText(/^chat\.linkToCopy/)).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText(/^chat\.linkToCopy/)).toBe(null)
  })
})
