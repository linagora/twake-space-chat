import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Forum } from '@/application/ports/Forum'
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
import { aRoom } from '@/test/builders'
import { InMemoryAssistantPanel } from '@/test/fakes/InMemoryAssistantPanel'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { type InMemoryCalendarAvailability } from '@/test/fakes/InMemoryCalendarAvailability'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { type InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'
import { ChatPane } from '@/ui/ChatPane'
import { ChatAppProvider } from '@/ui/chatAppContext'
import { setRoomSearchMatches } from '@/ui/roomSearchMatches'

import { routerState } from './chatPaneMocks'

/** The width of the window: MUI reads the breakpoints through matchMedia. */
export function atWidth(width: number): void {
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
export const PHONE = 375
export const DESKTOP = 1280

export const ME = '@me:test'
export const PEER = '@peer:test'
export const ROOM = '!room:test'
export const BOT: MyBot = {
  userId: '@bot_me:test',
  deviceId: 'BOT',
  masterKey: 'K'
}

export const anInfo = (overrides: Partial<RoomInfo> = {}): RoomInfo => ({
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

export const OWNER: RoomPermissions = {
  ...NO_PERMISSIONS,
  canInvite: true,
  canEncrypt: true,
  ownPowerLevel: ADMIN_LEVEL
}

export interface Seed {
  /** The room as the list has it; none: not in the list. */
  room?: Room
  /** Other rooms of the list (where to forward to). */
  otherRooms?: readonly Room[]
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
  /** A call is going on in the room, with these people in it (needs `hasCalls`). */
  callMembers?: readonly { userId: string; deviceId: string }[]
  /** The room is the direct room of the user with their assistant. */
  isAssistantRoom?: boolean
  /** The deployment has the Scribe (the AI of the composer). */
  hasScribe?: boolean
  /** The stack of the workplace has Twake Assistant (the pane beside a room). */
  hasAssistantPanel?: boolean
  /** The address book of the user; none: no address book (no ToM). */
  contacts?: readonly Contact[]
  /** What the user has read of the room, as the sync says it. */
  readStates?: readonly RoomReadState[]
  /** The ids of the pinned messages of the room, the last pinned last. */
  pinnedIds?: readonly string[]
  /** The pinned messages are still being fetched: `fetchPins` never answers. */
  isPinsPending?: boolean
  /** The presence of the people; none: no presence. */
  presence?: InMemoryPresence
  /** The calendar of the people (busy blocks by address); none: no feature. */
  calendar?: InMemoryCalendarAvailability
  /** Members whose identity changed (new device, new sign-in) and wait. */
  changedIdentities?: readonly string[]
  /** The account on screen is a supervised bot account (D946). */
  isSupervised?: boolean
  /** The display name of the account on screen, as its profile holds it. */
  ownName?: string
  /** Rendered next to the pane, under the same providers (a thread window). */
  beside?: ReactElement
  /** The forum port of the deployment: the posts of the forum rooms. */
  forum?: Forum
}

export interface PaneProps {
  isEmbedded?: boolean
  isInfoOpen?: boolean
  focusEventId?: string | null
  onToggleInfo?: () => void
  onSearch?: () => void
  onOpenThread?: (threadId: string) => void
  /** Opens the side pane of the pinned messages. */
  onShowPins?: () => void
  /** Twake Assistant is open beside the room. */
  isAssistantOpen?: boolean
  /** Opens or closes Twake Assistant beside the room. */
  onToggleAssistant?: (newSinceId: string | null) => void
}

export interface Pane {
  /** Twake Assistant, when the seed has it. */
  assistantPanel: InMemoryAssistantPanel
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  /** The encryption fake: `changedIdentities` shrinks as people are pinned. */
  encryption: InMemoryEncryption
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

/** The calls of the seed; a call already going on when `callMembers` says who is in. */
function callsOf(seed: Seed): InMemoryCalls {
  const calls = new InMemoryCalls()
  if (seed.callMembers) calls.members.set(ROOM, [...seed.callMembers])
  return calls
}

export function renderPane(seed: Seed, props: PaneProps = {}): Pane {
  // Read again on every fetch: `receive` changes it in place
  const served: Message[] = [...(seed.messages ?? [])]
  const repository = new InMemoryChatRepository({
    rooms: [...(seed.room ? [seed.room] : []), ...(seed.otherRooms ?? [])],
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
  if (seed.isPinsPending) {
    repository.fetchPins = () => new Promise(() => undefined)
  }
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
  const assistantPanel = new InMemoryAssistantPanel()
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  for (const userId of seed.changedIdentities ?? []) {
    encryption.changedIdentities.add(userId)
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption,
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(seed.bot && { botProvisioning: new InMemoryBotProvisioning(seed.bot) }),
    ...(seed.hasCalls && {
      calls: callsOf(seed),
      callMedia: new InMemoryCallMedia()
    }),
    ...(seed.forum && { forum: seed.forum }),
    ...(hasBook && { directory }),
    ...(seed.ownName !== undefined && {
      ownProfile: {
        fetchEditable: () => Promise.resolve({ name: true, avatar: true }),
        fetchProfile: () =>
          Promise.resolve({ name: seed.ownName ?? null, avatarUrl: null }),
        saveProfile: () => Promise.resolve({ ok: true as const })
      }
    }),
    ...(seed.presence && { presence: seed.presence }),
    ...(seed.calendar && { calendarAvailability: seed.calendar }),
    ...(seed.hasAssistantPanel && { assistantPanel }),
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
      <I18nProvider lang="en">
        <ChatAppProvider
          value={{
            app,
            accountKey: ME,
            userId: ME,
            ...(seed.isSupervised && { isSupervised: true }),
            ...(seed.publicPagesUrl && { publicPagesUrl: seed.publicPagesUrl })
          }}
        >
          {withToasts(
            <>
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
                {...(props.onShowPins && { onShowPins: props.onShowPins })}
                isAssistantOpen={props.isAssistantOpen ?? false}
                onToggleAssistant={props.onToggleAssistant ?? (() => undefined)}
              />
              {seed.beside}
            </>
          )}
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree(props.focusEventId ?? null))
  return {
    assistantPanel,
    repository,
    analytics,
    encryption,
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

export const channel = (overrides: Partial<Room> = {}): Room =>
  aRoom({ id: ROOM, name: 'General', ...overrides })
export const direct = (overrides: Partial<Room> = {}): Room =>
  aRoom({
    id: ROOM,
    name: 'Peer',
    kind: 'direct',
    directUserId: PEER,
    ...overrides
  })
export const directInfo = anInfo({
  name: 'Peer',
  directUserId: PEER,
  memberCount: 2
})
/** A direct message with Peer, both in it. */
export const DIRECT: Seed = {
  room: direct(),
  info: directInfo,
  memberIds: [ME, PEER]
}
/** The direct room of the user with their assistant. */
export const ASSISTANT_ROOM: Seed = {
  room: direct({ name: 'Assistant', directUserId: BOT.userId }),
  info: anInfo({ name: 'Assistant', directUserId: BOT.userId }),
  memberIds: [ME, BOT.userId],
  bot: BOT,
  isAssistantRoom: true
}

/** « Peer created the conversation », « Me joined »: no message yet. */
export const ROOM_EVENTS: readonly RoomEvent[] = [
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

export const aContact = (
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

export const ADD_PEER = 'header.addContact'
export const PEER_ADDED = 'profile.contactAdded {"name":"Peer"}'
export const UNBLOCK_PEER = 'header.unblockTitle {"name":"Peer"}'

/** The pane once the room has come: its heading is its name. */
export const opened = (name = 'General'): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name })

export const composerField = (): HTMLElement | null =>
  screen.queryByRole('textbox', { name: 'chat.composer' })

export const openHeaderMenu = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'info.more' }))
  return screen.findByRole('menu')
}

/** The user dismisses a toast or a dialog with Escape. */
export const pressEscape = (): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape'
  })
}

// The text of the composer is a contenteditable: the browser writes the
// page, then says so with an input event
export const typeInto = (field: HTMLElement, value: string): void => {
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
export function boxesUpToTimeline(card: HTMLElement): HTMLElement[] {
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
export function followsTheLines(card: HTMLElement): boolean {
  const last = screen.getAllByTestId('room-line').at(-1)
  return (
    last !== undefined &&
    (last.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
  )
}

/** The hooks every spec of the pane shares: what jsdom lacks, the mocks reset. */
export function setUpChatPaneSpec(): void {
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
    routerState.navigations.length = 0
    routerState.locationState = null
    routerState.address = ''
    routerState.pathname = '/'
    routerState.addressWrites.length = 0
  })

  afterEach(() => {
    // First: a test that failed under fake timers never leaves them on
    jest.useRealTimers()
    // The search of a room is kept out of the query cache
    act(() => {
      setRoomSearchMatches(ME, ROOM, null)
    })
  })
}
