/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type MouseEvent, type ReactElement, type ReactNode } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Message, type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { computeRole, type RoomMemberDetail } from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ThreadPanel } from './ThreadPanel'
import { ChatAppProvider } from './chatAppContext'

/*
 * Old groups of two become the person's direct message; their history is
 * never moved (Clément, 2026-11-20, completes D758 and D760). Two links,
 * shown only, nothing sent and the room untouched:
 * - in an old group of two that is not the conversation with the person, a
 *   banner says the conversation continues in the direct message, « Open »
 *   goes there, and the composer stays usable;
 * - in the conversation itself, a discreet line at its top lists the earlier
 *   conversations, one link each, named as the room list names them.
 * Opening a room asks the use case to adopt it, once, without ever waiting
 * for it nor showing its failure. Nothing shows for any other room, nor
 * while the answer is not there.
 *
 * The screen reads `app.rooms.fetchConversationOf(roomId)` and calls
 * `app.rooms.adoptConversation(roomId)`; their logic is specified with the
 * use cases (src/application), so this spec answers them itself.
 */

// react-router ships as ES modules only
const mockNavigations: string[] = []
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => (to: string) => {
    mockNavigations.push(to)
  },
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' },
  // A link of the router: an anchor to its address that navigates in the
  // app, never by loading the page again
  Link: ({
    to,
    children,
    onClick,
    ...rest
  }: {
    to: string
    children?: ReactNode
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  } & Record<string, unknown>) => (
    <a
      href={to}
      {...rest}
      onClick={event => {
        onClick?.(event)
        event.preventDefault()
        mockNavigations.push(to)
      }}
    >
      {children}
    </a>
  )
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ME = '@me:test'
const PEER = '@peer:test'
/** An unnamed group of two of the user and Peer, made before the DM. */
const OLD_GROUP = '!old-group:test'
/** The conversation with Peer: the room « Message » opens. */
const CONVERSATION = '!conversation:test'
/** Earlier rooms of two with Peer, named here as the room list names them. */
const FORMER_A = '!former-a:test'
const FORMER_B = '!former-b:test'
/** A channel of several people, no conversation with anyone. */
const CHANNEL = '!channel:test'

const ROOMS: readonly Room[] = [
  aRoom({ id: OLD_GROUP, name: 'Peer' }),
  aRoom({ id: CONVERSATION, name: 'Peer', kind: 'direct', directUserId: PEER }),
  aRoom({ id: FORMER_A, name: 'Launch prep' }),
  aRoom({ id: FORMER_B, name: 'Coffee chat' }),
  aRoom({ id: CHANNEL, name: 'General' })
]

const MESSAGES: Record<string, readonly Message[]> = {
  [OLD_GROUP]: [
    aMessage({
      id: '$old',
      senderId: PEER,
      senderName: 'Peer',
      text: 'Old words'
    })
  ],
  [CONVERSATION]: [
    aMessage({
      id: '$new',
      senderId: PEER,
      senderName: 'Peer',
      text: 'Fresh words'
    })
  ],
  [FORMER_A]: [],
  [FORMER_B]: [],
  [CHANNEL]: [
    aMessage({
      id: '$ch',
      senderId: PEER,
      senderName: 'Peer',
      text: 'Hello all'
    })
  ]
}

const anInfo = (room: Room): RoomInfo => ({
  roomId: room.id,
  name: room.name,
  avatarUrl: null,
  memberCount: room.id === CHANNEL ? 3 : 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
})

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

/** What `app.rooms.fetchConversationOf` answers, as the need states it. */
interface ConversationOf {
  peerId: string
  conversationRoomId: string
  formerRoomIds: readonly string[]
}

/** The two use cases this screen calls (assumed surface). */
interface ConversationUseCases {
  fetchConversationOf: (roomId: string) => Promise<ConversationOf | null>
  adoptConversation: (roomId: string) => Promise<unknown>
}

interface Seed {
  /** What the use case answers for each room; a room absent: null. */
  conversations?: Readonly<Record<string, ConversationOf>>
  /** The answer never comes. */
  isConversationPending?: boolean
  /** The read fails. */
  isConversationFailing?: boolean
  /** The read fails that many times, then answers. */
  conversationFailures?: number
  /** How the adoption ends. */
  adoption?: 'done' | 'failed' | 'pending'
  lang?: SupportedLanguage
  isEmbedded?: boolean
  /** The window of the thread of this message, in place of the pane. */
  threadId?: string
}

interface Pane {
  app: ChatApp
  analytics: InMemoryAnalytics
  adoptions: jest.Mock
  /** The pane now shows that room, as a click in the room list does. */
  open: (roomId: string) => void
  /** The messages of a room are now these, as a sync would bring them. */
  receive: (roomId: string, messages: readonly Message[]) => Promise<void>
  /** Every read answered, and what they started given time to run. */
  settled: () => Promise<void>
}

const never = <T,>(): Promise<T> => new Promise<T>(() => undefined)

function renderPane(roomId: string, seed: Seed = {}): Pane {
  const served = new Map(
    Object.entries(MESSAGES).map(([id, messages]) => [id, [...messages]])
  )
  const repository = new InMemoryChatRepository({
    rooms: ROOMS,
    infos: ROOMS.map(anInfo),
    messages: Object.fromEntries(served)
  })
  repository.syncState = 'ready'
  if (seed.threadId) {
    repository.seedThread(seed.threadId, [
      aMessage({ id: seed.threadId, senderId: PEER, text: 'Thread root' }),
      aMessage({ id: '$reply', senderId: PEER, text: 'Thread reply' })
    ])
  }
  const roomManagement = new InMemoryRoomManagement(ME)
  // Peer goes by « Peer » wherever the screen reads a name
  for (const id of [OLD_GROUP, CONVERSATION, FORMER_A, FORMER_B]) {
    roomManagement.members.set(id, [member(ME, 'Me'), member(PEER, 'Peer')])
  }
  roomManagement.members.set(CHANNEL, [
    member(ME, 'Me'),
    member(PEER, 'Peer'),
    member('@third:test', 'Third')
  ])
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  // Built here: `resetMocks` of the Jest config empties them between specs
  const adoptions = jest.fn((_roomId: string): Promise<unknown> => {
    if (seed.adoption === 'failed') return Promise.reject(new Error('503'))
    if (seed.adoption === 'pending') return never()
    return Promise.resolve(undefined)
  })
  let failuresLeft = seed.conversationFailures ?? 0
  const useCases: ConversationUseCases = {
    fetchConversationOf: id => {
      if (seed.isConversationPending) return never()
      if (seed.isConversationFailing) return Promise.reject(new Error('503'))
      if (failuresLeft > 0) {
        failuresLeft -= 1
        return Promise.reject(new Error('request_failed'))
      }
      return Promise.resolve(seed.conversations?.[id] ?? null)
    },
    adoptConversation: adoptions
  }
  Object.assign(app.rooms, useCases)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (shown: string): ReactElement => (
    <I18nProvider lang={seed.lang ?? 'en'}>
      <QueryClientProvider client={client}>
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          {withToasts(
            seed.threadId ? (
              <ThreadPanel
                roomId={shown}
                threadId={seed.threadId}
                onToggleExpanded={() => undefined}
                onToggleFolded={() => undefined}
                onClose={() => undefined}
                onOpenProfile={() => undefined}
                onOpenRoom={() => undefined}
              />
            ) : (
              // RoomsScreen keys the pane by its room
              <ChatPane
                key={shown}
                roomId={shown}
                isInfoOpen={false}
                onToggleInfo={() => undefined}
                onSearch={() => undefined}
                onOpenThread={() => undefined}
                onOpenProfile={() => undefined}
                focusEventId={null}
                isListFolded={false}
                onToggleList={() => undefined}
                isEmbedded={seed.isEmbedded ?? false}
              />
            )
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  const { rerender } = renderWithTheme(tree(roomId))
  return {
    app,
    analytics,
    adoptions,
    open: id => {
      rerender(themed(tree(id)))
    },
    receive: async (id, messages) => {
      const list = served.get(id)
      if (!list) throw new Error(`no room ${id}`)
      list.splice(0, list.length, ...messages)
      await act(() => client.invalidateQueries())
    },
    settled: async () => {
      await waitFor(() => {
        expect(client.isFetching()).toBe(0)
      })
      await act(
        () =>
          new Promise<void>(resolve => {
            setTimeout(resolve, 50)
          })
      )
    }
  }
}

/** The old group of two, whose conversation with Peer is now elsewhere. */
const OLD_GROUP_ANSWER: ConversationOf = {
  peerId: PEER,
  conversationRoomId: CONVERSATION,
  formerRoomIds: [OLD_GROUP, FORMER_A]
}
/** The conversation with Peer, with the rooms of two that came before it. */
const CONVERSATION_ANSWER: ConversationOf = {
  peerId: PEER,
  conversationRoomId: CONVERSATION,
  formerRoomIds: [FORMER_A, FORMER_B]
}
const ANSWERS = {
  [OLD_GROUP]: OLD_GROUP_ANSWER,
  [CONVERSATION]: CONVERSATION_ANSWER
}

const BANNER_EN = 'Your conversation with Peer continues in your direct message'
const BANNER_FR =
  'Votre conversation avec Peer continue dans votre message direct'
const LINE_EN = 'Earlier conversations with Peer'

/** Where the screen asked to go, ids written back as they are. */
const navigations = (): string[] =>
  mockNavigations.map(to => decodeURIComponent(to))

const composer = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

/** The user can write in it: a disabled field is no longer editable. */
const isWritable = (field: HTMLElement): boolean =>
  field.getAttribute('contenteditable') !== 'false' &&
  field.getAttribute('aria-disabled') !== 'true'

beforeEach(() => {
  stubMediaBrowser()
  mockNavigations.length = 0
})

describe('an old group of two whose conversation continues in the direct message', () => {
  it('says so in a banner, with the name of the person', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS })

    expect(await screen.findByText(BANNER_EN)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
  })

  it('says so in French too', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS, lang: 'fr' })

    expect(await screen.findByText(BANNER_FR)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toBeTruthy()
  })

  it('opens the direct message on « Open »', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS })

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(navigations()).toEqual([`/rooms/${CONVERSATION}`])
  })

  it('inside Twake Space, asks for the same room: the frame opens it in a tab of Chat (StayInFrame, D144)', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS, isEmbedded: true })

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(navigations()).toEqual([`/rooms/${CONVERSATION}`])
  })

  it('counts the press on « Open » in the analytics', async () => {
    const { analytics } = renderPane(OLD_GROUP, { conversations: ANSWERS })

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'direct_conversation_opened_from_banner'
      })
    )
  })

  it('keeps the history and the composer usable: nothing is blocked', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS })
    await screen.findByText(BANNER_EN)

    expect(screen.getByText('Old words')).toBeTruthy()
    expect(isWritable(composer())).toBe(true)
  })

  it('shows the banner before the composer, never after it', async () => {
    renderPane(OLD_GROUP, { conversations: ANSWERS })
    const banner = await screen.findByText(BANNER_EN)

    expect(
      banner.compareDocumentPosition(composer()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('lists no earlier conversations: that is the line of the direct message', async () => {
    const pane = renderPane(OLD_GROUP, { conversations: ANSWERS })
    await screen.findByText(BANNER_EN)
    await pane.settled()

    expect(screen.queryByText(LINE_EN)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Launch prep' })).toBeNull()
  })
})

describe('the conversation with a person that has earlier rooms of two', () => {
  it('shows a line « Earlier conversations with » the person', async () => {
    renderPane(CONVERSATION, { conversations: ANSWERS })

    expect(await screen.findByText(LINE_EN)).toBeTruthy()
  })

  it('links each earlier room once, by the name the room list gives it', async () => {
    renderPane(CONVERSATION, { conversations: ANSWERS })
    await screen.findByText(LINE_EN)

    const launch = await screen.findAllByRole('link', { name: 'Launch prep' })
    const coffee = screen.getAllByRole('link', { name: 'Coffee chat' })
    expect([launch.length, coffee.length]).toEqual([1, 1])
  })

  it('opens an earlier room from its link, in the app', async () => {
    renderPane(CONVERSATION, { conversations: ANSWERS })

    const link = await screen.findByRole('link', { name: 'Coffee chat' })
    fireEvent.click(link)

    // Its address, for a new tab, and a navigation of the app on a click:
    // a bare anchor would load the page again (or the frame of Twake Space)
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toBe(
      `/rooms/${FORMER_B}`
    )
    expect(navigations()).toEqual([`/rooms/${FORMER_B}`])
  })

  it('counts the press on an earlier room in the analytics', async () => {
    const { analytics } = renderPane(CONVERSATION, { conversations: ANSWERS })

    fireEvent.click(await screen.findByRole('link', { name: 'Launch prep' }))

    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'former_conversation_opened' })
    )
  })

  it('shows no banner: the user is already in the direct message', async () => {
    const pane = renderPane(CONVERSATION, { conversations: ANSWERS })
    await screen.findByText(LINE_EN)
    await pane.settled()

    expect(screen.queryByText(BANNER_EN)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull()
  })

  it('keeps its own messages and composer', async () => {
    renderPane(CONVERSATION, { conversations: ANSWERS })
    await screen.findByText(LINE_EN)

    expect(screen.getByText('Fresh words')).toBeTruthy()
    expect(isWritable(composer())).toBe(true)
  })
})

describe('where nothing shows', () => {
  /** Neither the banner nor the line, the room itself shown. */
  const expectNothing = (text: string): void => {
    expect(screen.getByText(text)).toBeTruthy()
    expect(screen.queryByText(BANNER_EN)).toBeNull()
    expect(screen.queryByText(LINE_EN)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull()
  }

  it('a room that is no conversation with anyone (the use case answers null)', async () => {
    const pane = renderPane(CHANNEL, { conversations: ANSWERS })
    await screen.findByText('Hello all')
    await pane.settled()

    expectNothing('Hello all')
  })

  it('the window of a thread of the old group', async () => {
    const pane = renderPane(OLD_GROUP, {
      conversations: ANSWERS,
      threadId: '$old'
    })
    await screen.findByText('Thread reply')
    await pane.settled()

    expectNothing('Thread reply')
  })

  it('the direct message without earlier rooms: no line, no empty list', async () => {
    const pane = renderPane(CONVERSATION, {
      conversations: {
        [CONVERSATION]: { ...CONVERSATION_ANSWER, formerRoomIds: [] }
      }
    })
    await screen.findByText('Fresh words')
    await pane.settled()

    expectNothing('Fresh words')
  })

  it('while the answer is not there', async () => {
    renderPane(OLD_GROUP, {
      conversations: ANSWERS,
      isConversationPending: true
    })
    await screen.findByText('Old words')
    await act(
      () =>
        new Promise<void>(resolve => {
          setTimeout(resolve, 50)
        })
    )

    expectNothing('Old words')
  })

  it('when the answer cannot be read: the room as it is, no error', async () => {
    const pane = renderPane(OLD_GROUP, {
      conversations: ANSWERS,
      isConversationFailing: true
    })
    await screen.findByText('Old words')
    await pane.settled()

    expectNothing('Old words')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

// The read fails rather than answering null when the room list is not
// brought in time (PR #1379); the lead, 2026-11-21, point 2b: nothing shown,
// and it is tried again, so that the banner and the line appear once it
// answers
describe('a read of the conversation that failed', () => {
  it('is tried again: the banner shows once it answers, at the latest on the next open', async () => {
    const pane = renderPane(OLD_GROUP, {
      conversations: ANSWERS,
      conversationFailures: 1
    })
    await screen.findByText('Old words')
    await pane.settled()
    expect(screen.queryByText(BANNER_EN)).toBeNull()

    pane.open(CHANNEL)
    await screen.findByText('Hello all')
    pane.open(OLD_GROUP)

    expect(await screen.findByText(BANNER_EN)).toBeTruthy()
  })

  it('is tried again in the direct message too: the line of earlier conversations shows', async () => {
    const pane = renderPane(CONVERSATION, {
      conversations: ANSWERS,
      conversationFailures: 1
    })
    await screen.findByText('Fresh words')
    await pane.settled()
    expect(screen.queryByText(LINE_EN)).toBeNull()

    pane.open(CHANNEL)
    await screen.findByText('Hello all')
    pane.open(CONVERSATION)

    expect(await screen.findByText(LINE_EN)).toBeTruthy()
  })
})

describe('a room opened is adopted', () => {
  it('asks the use case to adopt the room once it opens', async () => {
    const pane = renderPane(OLD_GROUP, { conversations: ANSWERS })
    await pane.settled()

    expect(pane.adoptions.mock.calls).toEqual([[OLD_GROUP]])
  })

  it('asks once per opened room, not on every new message', async () => {
    const pane = renderPane(OLD_GROUP, { conversations: ANSWERS })
    await pane.settled()

    await pane.receive(OLD_GROUP, [
      ...(MESSAGES[OLD_GROUP] ?? []),
      aMessage({
        id: '$more',
        senderId: PEER,
        senderName: 'Peer',
        text: 'More'
      })
    ])
    await screen.findByText('More')
    await pane.settled()
    pane.open(CONVERSATION)
    await screen.findByText('Fresh words')
    await pane.settled()

    expect(pane.adoptions.mock.calls).toEqual([[OLD_GROUP], [CONVERSATION]])
  })

  it('never waits for it: the room shows while the adoption runs', async () => {
    const pane = renderPane(OLD_GROUP, {
      conversations: ANSWERS,
      adoption: 'pending'
    })

    expect(await screen.findByText('Old words')).toBeTruthy()
    expect(isWritable(composer())).toBe(true)
    await waitFor(() => {
      expect(pane.adoptions).toHaveBeenCalledWith(OLD_GROUP)
    })
  })

  it('never shows its failure', async () => {
    const pane = renderPane(CHANNEL, { adoption: 'failed' })
    await screen.findByText('Hello all')
    await pane.settled()

    expect(pane.adoptions).toHaveBeenCalledWith(CHANNEL)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Hello all')).toBeTruthy()
  })
})
