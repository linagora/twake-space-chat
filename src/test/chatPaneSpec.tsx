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

export function atWidth(width: number): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches:
        !query.includes('prefers-reduced-motion') &&
        (!min || width >= Number(min[1])) &&
        (!max || width <= Number(max[1])),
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

const NAMES: Record<string, string> = {
  [ME]: 'Me',
  [PEER]: 'Peer',
  [BOT.userId]: 'Assistant'
}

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
  room?: Room
  otherRooms?: readonly Room[]
  info?: RoomInfo
  messages?: readonly Message[]
  olderPages?: readonly (readonly Message[])[]
  events?: readonly RoomEvent[]
  permissions?: RoomPermissions
  memberIds?: readonly string[]
  ignoredUsers?: readonly string[]
  syncState?: 'initial' | 'ready'
  isViewPending?: boolean
  isRoomLate?: boolean
  isTimelinePending?: boolean
  deletedBefore?: number
  bot?: MyBot
  publicPagesUrl?: string
  isPublicOutside?: boolean
  isUnnamedOnServer?: boolean
  hasCalls?: boolean
  callMembers?: readonly { userId: string; deviceId: string }[]
  isAssistantRoom?: boolean
  hasScribe?: boolean
  hasAssistantPanel?: boolean
  contacts?: readonly Contact[]
  readStates?: readonly RoomReadState[]
  pinnedIds?: readonly string[]
  isPinsPending?: boolean
  presence?: InMemoryPresence
  calendar?: InMemoryCalendarAvailability
  changedIdentities?: readonly string[]
  isSupervised?: boolean
  ownName?: string
  beside?: ReactElement
  forum?: Forum
}

export interface PaneProps {
  isEmbedded?: boolean
  isInfoOpen?: boolean
  focusEventId?: string | null
  onToggleInfo?: () => void
  onSearch?: () => void
  onOpenThread?: (threadId: string) => void
  onShowPins?: () => void
  isAssistantOpen?: boolean
  onToggleAssistant?: (newSinceId: string | null) => void
}

export interface Pane {
  assistantPanel: InMemoryAssistantPanel
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  encryption: InMemoryEncryption
  receive: (messages: readonly Message[]) => Promise<void>
  follow: (focusEventId: string | null) => void
  arrive: () => Promise<void>
  joinCall: () => Promise<void>
  reopen: () => void
  directory: InMemoryDirectory
  settled: (isBookExpected?: boolean) => Promise<void>
}

function callsOf(seed: Seed): InMemoryCalls {
  const calls = new InMemoryCalls()
  if (seed.callMembers) calls.members.set(ROOM, [...seed.callMembers])
  return calls
}

export function renderPane(seed: Seed, props: PaneProps = {}): Pane {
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
  if (seed.isUnnamedOnServer) {
    roomManagement.fetchRoomPreview = () =>
      Promise.resolve({
        roomId: ROOM,
        alias: null,
        name: ROOM,
        topic: null,
        memberCount: 2,
        access: 'open',
        kind: 'channel',
        avatarUrl: null,
        isJoined: true
      })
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
export const DIRECT: Seed = {
  room: direct(),
  info: directInfo,
  memberIds: [ME, PEER]
}
export const ASSISTANT_ROOM: Seed = {
  room: direct({ name: 'Assistant', directUserId: BOT.userId }),
  info: anInfo({ name: 'Assistant', directUserId: BOT.userId }),
  memberIds: [ME, BOT.userId],
  bot: BOT,
  isAssistantRoom: true
}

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

export const opened = (name = 'General'): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name })

export const composerField = (): HTMLElement | null =>
  screen.queryByRole('textbox', { name: 'chat.composer' })

export const openHeaderMenu = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'info.more' }))
  return screen.findByRole('menu')
}

export const pressEscape = (): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape'
  })
}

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

export function followsTheLines(card: HTMLElement): boolean {
  const last = screen.getAllByTestId('room-line').at(-1)
  return (
    last !== undefined &&
    (last.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
  )
}

export function setUpChatPaneSpec(): void {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  beforeEach(() => {
    atWidth(DESKTOP)
    routerState.navigations.length = 0
    routerState.locationState = null
    routerState.address = ''
    routerState.pathname = '/'
    routerState.addressWrites.length = 0
  })

  afterEach(() => {
    jest.useRealTimers()
    act(() => {
      setRoomSearchMatches(ME, ROOM, null)
    })
  })
}
