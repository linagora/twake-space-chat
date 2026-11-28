/** @jest-environment jsdom */
// #1363: the people of the directory of ToM are asked once the typing rests
// (about 250 ms, as the search of messages waits): typing « marketing » key
// by key sends one POST lookup/match, not one per key. Each one is taken
// from the rate limit of the user at ToM (100 a minute).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { type Contact } from '@/domain/contact'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!x', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: {
    searchContacts: jest.fn(
      (_text: string, _input: string): Promise<Contact[]> => Promise.resolve([])
    )
  },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchSyncState: () => Promise.resolve('ready'),
    fetchRoomListProgress: () =>
      Promise.resolve({ shown: 1, total: 1, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve(),
    startDirectChat: jest.fn()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account', userId: '@me:x' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
jest.mock('./useFolders', () => ({
  useFolders: () => ({ folders: [], remove: () => Promise.resolve() }),
  folderLabel: () => '',
  folderEditPath: () => ''
}))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({
    density: 'comfortable',
    clock: '24h',
    roomOrder: 'recent'
  })
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => new Map(),
  useToggleVoiceRoom: () => ({ toggle: () => undefined, error: null }),
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: ({
    search
  }: {
    search: {
      value: string
      onChange: React.ChangeEventHandler<HTMLInputElement>
    }
  }) => (
    <input
      aria-label="Search"
      value={search.value}
      onChange={search.onChange}
    />
  )
}))

const martin: Contact = {
  userId: '@martin:x',
  displayName: 'Martin Marketing',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

/** The time between two keys of someone typing at a normal pace. */
const BETWEEN_KEYS_MS = 100

const advance = (ms: number): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })

function renderList(): void {
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } }
  })
  client.setQueryData(chatKeys.rooms('account'), [])
  client.setQueryData(chatKeys.sync('account'), 'ready')
  renderWithTheme(
    <QueryClientProvider client={client}>
      <RoomList />
    </QueryClientProvider>
  )
}

/** Types `text` one key after the other, as a person does. */
async function typeKeyByKey(text: string): Promise<void> {
  const field = screen.getByRole('textbox', { name: 'Search' })
  for (let end = 1; end <= text.length; end += 1) {
    fireEvent.change(field, { target: { value: text.slice(0, end) } })
    await advance(BETWEEN_KEYS_MS)
  }
}

const searched = (): unknown[] =>
  mockApp.contacts.searchContacts.mock.calls.map(([text]) => text)

describe('RoomList, the people search waits for the typing to rest (#1363)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockApp.contacts.searchContacts.mockResolvedValue([martin])
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('typing « marketing » key by key asks the directory once, for « marketing »', async () => {
    renderList()

    await typeKeyByKey('marketing')
    await advance(1000)

    expect(searched()).toEqual(['marketing'])
  })

  it('asks nothing while the typing goes on', async () => {
    renderList()

    await typeKeyByKey('marketi')

    expect(searched()).toEqual([])
  })

  it('the person found shows once the typing rested', async () => {
    renderList()

    await typeKeyByKey('marketing')
    await advance(1000)

    expect(
      screen.getByRole('button', { name: /Martin Marketing/ })
    ).toBeTruthy()
  })

  it('a pause between two words asks for each settled text, and only those', async () => {
    renderList()

    await typeKeyByKey('working')
    await advance(1000)
    await typeKeyByKey('working group')
    await advance(1000)

    expect(searched()).toEqual(['working', 'working group'])
  })
})
