/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type AssistantConsent } from '@/domain/assistantConsent'
import { type MyBot } from '@/domain/bot'
import { type Message, type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  type RoomPermissions
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'
import { setRoomSearchMatches } from './roomSearchMatches'

/*
 * Characterization of the conversation pane (header, waits, empty states,
 * composer area, head of the timeline, search bar): what the user sees
 * today, so that its split into smaller parts changes nothing visible.
 */

// react-router ships as ES modules only
let isNarrow = false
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
  permissions?: RoomPermissions
  memberIds?: readonly string[]
  ignoredUsers?: readonly string[]
  syncState?: 'initial' | 'ready'
  deletedBefore?: number
  bot?: MyBot
  publicPagesUrl?: string
  /** A public room of the directory: seen from outside. */
  isPublicOutside?: boolean
  /** The deployment has calls (LiveKit): the header offers one. */
  hasCalls?: boolean
  /** The room is the direct room of the user with their assistant. */
  isAssistantRoom?: boolean
}

interface PaneProps {
  isEmbedded?: boolean
  isInfoOpen?: boolean
  focusEventId?: string | null
  onToggleInfo?: () => void
  onSearch?: () => void
}

function setUp(seed: Seed): {
  repository: InMemoryChatRepository
  render: (props?: PaneProps) => void
} {
  const repository = new InMemoryChatRepository({
    rooms: seed.room ? [seed.room] : [],
    infos: seed.info ? [seed.info] : [],
    messages: { [ROOM]: seed.messages ?? [] },
    olderPages: seed.olderPages ? { [ROOM]: seed.olderPages } : {}
  })
  repository.syncState = seed.syncState ?? 'ready'
  repository.ignoredUsers = seed.ignoredUsers ?? []
  if (seed.deletedBefore !== undefined) {
    repository.deletedChats = { [ROOM]: { before_ts: seed.deletedBefore } }
  }
  const roomManagement = new InMemoryRoomManagement(ME)
  if (seed.permissions) roomManagement.permissions.set(ROOM, seed.permissions)
  if (seed.isAssistantRoom) {
    roomManagement.fetchDirectRoomId = () => Promise.resolve(ROOM)
  }
  for (const userId of seed.memberIds ?? []) {
    roomManagement.memberJoins(ROOM, userId)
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
    })
  })
  return {
    repository,
    render: (props = {}) => {
      renderWithTheme(
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              ...(seed.publicPagesUrl && {
                publicPagesUrl: seed.publicPagesUrl
              })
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
    }
  }
}

const renderPane = (seed: Seed, props?: PaneProps): void => {
  setUp(seed).render(props)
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

/** The pane once the room has come: its heading is its name. */
const opened = (name = 'General'): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name })

const composerField = (): HTMLElement | null =>
  screen.queryByRole('textbox', { name: 'chat.composer' })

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

describe('ChatPane', () => {
  // jsdom lays nothing out; the media queries say a large screen, unless a
  // test asks for a phone
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  beforeEach(() => {
    isNarrow = false
    // Set again before each test: Jest resets the mocks (`resetMocks`)
    window.matchMedia = jest.fn().mockImplementation(() => ({
      matches: isNarrow,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }))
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
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME, PEER]
      })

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
      isNarrow = true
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
      renderPane({
        room: direct({ name: 'Assistant', directUserId: BOT.userId }),
        info: anInfo({ name: 'Assistant', directUserId: BOT.userId }),
        messages: [aMessage()],
        memberIds: [ME, BOT.userId],
        bot: BOT,
        isAssistantRoom: true,
        hasCalls: true
      })

      await opened('Assistant')
      await screen.findByTestId('header-more')
      expect(screen.queryByTestId('start-call')).toBeNull()
    })

    it('opens the info from « Room info » of the « … », and leaves it open', async () => {
      const onToggleInfo = jest.fn()
      const { render } = setUp({ room: channel(), info: anInfo() })
      render({ onToggleInfo })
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
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME, PEER],
        permissions: OWNER
      })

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
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME, PEER],
        ignoredUsers: [PEER]
      })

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

    it('gives the composer way to « Unblock user » for a blocked person', async () => {
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME, PEER],
        ignoredUsers: [PEER],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      const bar = await screen.findByTestId('unblock-bar')
      expect(within(bar).getByTestId('unblock-user')).toBeTruthy()
      expect(composerField()).toBeNull()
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
      const { repository, render } = setUp({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      repository.failSendingWith('request_failed')
      render()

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
  })

  it('says the room is not ready when a message goes out too early', async () => {
    const { repository, render } = setUp({
      room: channel(),
      info: anInfo(),
      messages: [aMessage()]
    })
    repository.failSendingWith('room_not_ready')
    render()

    typeInto(
      await screen.findByRole('textbox', { name: 'chat.composer' }),
      'too soon'
    )
    fireEvent.click(await screen.findByTestId('composer-send'))

    expect((await screen.findByTestId('composer-problem')).textContent).toBe(
      'chat.notReady'
    )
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
