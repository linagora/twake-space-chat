/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type RoomInfo } from '@/domain/message'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { CreateRoomView } from './CreateRoomScreen'
import { LiveUpdates } from './LiveUpdates'
import { ChatAppProvider } from './chatAppContext'

/*
 * The user makes a group and lands in it. The room is theirs: while the sync
 * has not brought it yet, nothing is asked that only a room the user is NOT
 * in needs (its preview, MSC3266; the archive of the rooms they left), and
 * the empty conversation shows as soon as the room comes.
 *
 * The spec goes the way the user does (the form, « Create », then the
 * conversation at the address the form navigated to, with what it left in
 * the navigation), so it holds wherever the app keeps « just created ».
 */

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

// react-router ships as ES modules only: the address is kept here
interface MockLocation {
  pathname: string
  search: string
  state: unknown
  key: string
}
let mockLocation: MockLocation
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
  useSearchParams: () => [
    new URLSearchParams(mockLocation.search),
    () => undefined
  ],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'REPLACE',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))

const ME = '@me:test'
/** The id the fake server gives the first room created. */
const NEW_ROOM = '!new1'

beforeEach(() => {
  mockLocation = { pathname: '/new/group', search: '', state: null, key: 'k1' }
  mockNavigate.mockReset()
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  // jsdom has neither
  globalThis.ResizeObserver = class {
    observe = (): void => undefined
    unobserve = (): void => undefined
    disconnect = (): void => undefined
  }
  Element.prototype.scrollIntoView = () => undefined
})

interface Options {
  /** The first read of the room, the room absent, is slow to answer. */
  isFirstReadSlow?: boolean
  /** Where the page opens; the Create form of a group unless said. */
  at?: string
}

interface Created {
  management: InMemoryRoomManagement
  /** The slow first read of the room answers at last: the room was absent. */
  answerFirstRead: () => void
  /** The rooms whose preview was asked to the server. */
  previewsAsked: readonly string[]
  /** How many times the archive was read so far. */
  archiveReads: () => number
  /** The sync brings the new room: it is now in the store of the client. */
  syncBringsRoom: () => Promise<void>
  /** Every read the screen asked for has answered. */
  settled: () => Promise<void>
}

interface Page extends Created {
  /** Draws the page of the address again, after a navigation. */
  show: () => void
}

/** The app on the in-memory fakes, at the address of `mockLocation`. */
function openPage(options: Options = {}): Page {
  if (options.at) mockLocation = { ...mockLocation, pathname: options.at }
  // The first sync is done; the room just created is not in it yet
  const info: RoomInfo = {
    roomId: NEW_ROOM,
    name: 'Friends',
    avatarUrl: null,
    memberCount: 1,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  }
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: NEW_ROOM, name: 'Friends' })],
    infos: [info],
    messages: {}
  })
  repository.syncState = 'ready'
  repository.roomEvents[NEW_ROOM] = []
  // The store of the client holds the room only once the sync brought it
  let isSynced = false
  let answerFirstRead = (): void => undefined
  let held: Promise<null> | null = options.isFirstReadSlow
    ? new Promise(resolve => {
        answerFirstRead = () => {
          resolve(null)
        }
      })
    : null
  const readInfo = repository.fetchRoomInfo.bind(repository)
  repository.fetchRoomInfo = roomId => {
    // Read before the sync brought the room, answered late
    const slow = held
    held = null
    if (slow) return slow
    return isSynced ? readInfo(roomId) : Promise.resolve(null)
  }
  const readList = repository.fetchRoomList.bind(repository)
  repository.fetchRoomList = () => (isSynced ? readList() : Promise.resolve([]))
  const management = new InMemoryRoomManagement(ME)
  const previewsAsked: string[] = []
  const readPreview = management.fetchRoomPreview.bind(management)
  management.fetchRoomPreview = roomId => {
    previewsAsked.push(roomId)
    return readPreview(roomId)
  }
  let archiveReads = 0
  const readArchive = management.fetchArchive.bind(management)
  management.fetchArchive = () => {
    archiveReads += 1
    return readArchive()
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: management,
    directory: new InMemoryDirectory({ contacts: [] }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const page = (): ReactElement => {
    const room = /\/rooms\/([^/?]+)/.exec(mockLocation.pathname)?.[1]
    return (
      <I18nProvider lang="en">
        <QueryClientProvider client={client}>
          <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
            <LiveUpdates />
            {withToasts(
              room ? (
                <ChatPane
                  key={room}
                  roomId={decodeURIComponent(room)}
                  isInfoOpen={false}
                  onToggleInfo={() => undefined}
                  onSearch={() => undefined}
                  onOpenThread={() => undefined}
                  onOpenProfile={() => undefined}
                  focusEventId={null}
                  isListFolded={false}
                  onToggleList={() => undefined}
                  isEmbedded={false}
                />
              ) : (
                <CreateRoomView kind="group" />
              )
            )}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
  }
  const { rerender } = renderWithTheme(page())
  return {
    management,
    previewsAsked,
    archiveReads: () => archiveReads,
    answerFirstRead: () => {
      answerFirstRead()
    },
    show: () => {
      rerender(themed(page()))
    },
    settled: async () => {
      await waitFor(() => {
        expect(client.isFetching()).toBe(0)
      })
    },
    // As the client tells of a sync: the screens read again what changed
    syncBringsRoom: async () => {
      isSynced = true
      await act(async () => {
        repository.notifyChange()
        await Promise.resolve()
      })
    }
  }
}

/**
 * The user makes the group « Friends », alone in it, and the app shows the
 * conversation it navigated to. The sync has not brought the room yet.
 */
async function createGroupAndLand(options: Options = {}): Promise<Created> {
  const page = openPage(options)
  fireEvent.click(await screen.findByTestId('create-group-next'))
  fireEvent.change(screen.getByTestId('create-name'), {
    target: { value: 'Friends' }
  })
  fireEvent.click(screen.getByTestId('create-submit'))
  await waitFor(() => {
    expect(mockNavigate).toHaveBeenCalled()
  })
  // The router goes where the form said, with what the form left for it
  const [to, navigation] = mockNavigate.mock.calls[0] as [
    string,
    { state?: unknown } | undefined
  ]
  const [pathname = '', search = ''] = to.split('?')
  expect(pathname).toBe(`/rooms/${encodeURIComponent(NEW_ROOM)}`)
  mockLocation = {
    pathname,
    search,
    state: navigation?.state ?? null,
    key: 'k2'
  }
  page.show()
  return page
}

/** Time goes by, the screen left to itself. */
const wait = (ms: number): Promise<void> =>
  act(
    () =>
      new Promise<void>(resolve => {
        setTimeout(resolve, ms)
      })
  )

describe('the group the user just created, before the sync brings it', () => {
  it('asks the server for no preview of it', async () => {
    const { previewsAsked, settled } = await createGroupAndLand()
    await settled()

    expect(previewsAsked).not.toContain(NEW_ROOM)
  })

  it('does not read the archive again and again while it waits', async () => {
    const { archiveReads, settled } = await createGroupAndLand()
    await settled()
    const readsAtLanding = archiveReads()

    // Long enough for two turns of a poll every second
    await wait(2500)

    expect(archiveReads()).toBe(readsAtLanding)
  }, 15_000)

  it('waits for it without calling it unknown', async () => {
    const { settled } = await createGroupAndLand()
    await settled()

    expect(screen.getByTestId('chat-loading')).toBeTruthy()
    expect(screen.queryByTestId('room-unavailable')).toBeNull()
    expect(screen.queryByTestId('empty-conversation')).toBeNull()
  })
})

describe('the group the user just created, once the sync brings it', () => {
  it('shows the empty conversation under its name', async () => {
    const { settled, syncBringsRoom } = await createGroupAndLand()
    // The room was read, absent, before the sync brought it
    await settled()
    await syncBringsRoom()

    expect(await screen.findByTestId('empty-conversation')).toBeTruthy()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Friends' })
    ).toBeTruthy()
  })

  it('shows it even when the room was first read just before it came', async () => {
    const { answerFirstRead, syncBringsRoom } = await createGroupAndLand({
      isFirstReadSlow: true
    })
    await syncBringsRoom()
    // The screens were told of the sync while that first read was on its way
    await wait(400)
    answerFirstRead()

    expect(
      await screen.findByTestId('empty-conversation', {}, { timeout: 3000 })
    ).toBeTruthy()
  }, 15_000)
})

describe('the group the user just created, when the sync never brings it', () => {
  // What the navigation says of the room outlives a reload, and the user may
  // have left the room since: it cannot hide the room for ever
  it('is asked for and called unavailable in the end, as a room nobody knows', async () => {
    const { previewsAsked } = await createGroupAndLand()

    // What a room nobody knows gets (`/rooms/!nowhere` on this page)
    expect(
      await screen.findByTestId('room-unavailable', {}, { timeout: 10_000 })
    ).toBeTruthy()
    await waitFor(() => {
      expect(previewsAsked).toContain(NEW_ROOM)
    })
    expect(screen.queryByTestId('chat-loading')).toBeNull()
  }, 20_000)

  it('says the user was banned from it once the archive lists it', async () => {
    const { management } = await createGroupAndLand()
    management.archive = [
      {
        roomId: NEW_ROOM,
        name: 'Friends',
        isDirect: false,
        leftAt: 1,
        ban: { by: null, reason: null }
      }
    ]

    expect(
      await screen.findByText(
        'You were banned from this room.',
        {},
        { timeout: 12_000 }
      )
    ).toBeTruthy()
  }, 20_000)
})

describe('a room the user was banned from, opened by its address', () => {
  it('still says so when the archive learns of it after the room opened', async () => {
    const { management, settled } = openPage({ at: '/rooms/!gone' })
    await settled()
    management.archive = [
      {
        roomId: '!gone',
        name: 'Gone',
        isDirect: false,
        leftAt: 1,
        ban: { by: null, reason: null }
      }
    ]

    expect(
      await screen.findByText(
        'You were banned from this room.',
        {},
        { timeout: 8000 }
      )
    ).toBeTruthy()
  }, 15_000)
})
