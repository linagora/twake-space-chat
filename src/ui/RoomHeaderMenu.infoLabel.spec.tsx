/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { RoomHeaderMenu } from './RoomHeaderMenu'
import { ChatAppProvider } from './chatAppContext'
import { type useI18n } from './useI18n'

// Issue #1479: the « … » of the header said « Room info » and the panel it
// opens was titled « Group info ». The item and the panel use the same
// words (D188 titles the panel; D75, D186 the menu): one key, so one text in
// every locale.

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
// The keys stand for the words: the same key is the same text in every
// locale. A test that reads the English words sets `mockEnglish`.
let mockEnglish = false
jest.mock('./useI18n', () => {
  const actual = jest.requireActual<{ useI18n: typeof useI18n }>('./useI18n')
  return {
    useI18n: () =>
      mockEnglish ? actual.useI18n() : { t: (key: string) => key, lang: 'en' }
  }
})
afterEach(() => {
  mockEnglish = false
})
jest.mock('./JumpToDate', () => ({ JumpToDate: () => null }))

const ME = '@me:test'
const PEER = '@peer:test'
const ROOM = '!room:test'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'Team',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

/** The header menu and the info panel of one room, side by side. */
function renderBoth(room: Room): void {
  stubMediaBrowser()
  const isDirect = room.kind === 'direct'
  const repository = new InMemoryChatRepository({
    rooms: [room],
    infos: [isDirect ? { ...info, directUserId: PEER } : info],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    calls: new InMemoryCalls(),
    callMedia: new InMemoryCallMedia()
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <I18nProvider lang="en">
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <RoomHeaderMenu
            roomId={ROOM}
            isDirect={isDirect}
            peerId={isDirect ? PEER : null}
            name="Team"
            notificationLevel="all"
            onOpenInfo={() => undefined}
            onOpenProfile={() => undefined}
          />
          <InfoPanel roomId={ROOM} onClose={() => undefined} />
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
}

/** The panel titled `title` once the room is read, then the item of the « … ». */
async function expectSameWords(title: string): Promise<void> {
  expect(
    await screen.findByRole('heading', { level: 1, name: title })
  ).toBeTruthy()
  fireEvent.click(screen.getByTestId('header-more'))
  const menu = await screen.findByRole('menu')
  expect(within(menu).getByRole('menuitem', { name: title })).toBeTruthy()
}

describe('the header menu item that opens the info says what the panel is titled', () => {
  it('a group says « Group info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Team' }))
    await expectSameWords('info.title.group')
  })

  it('a channel of a space says « Channel info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Team', parentSpaceIds: ['!s:test'] }))
    await expectSameWords('info.title.channel')
  })

  it('a broadcast channel says « Channel info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Team', kind: 'broadcast' }))
    await expectSameWords('info.title.channel')
  })

  it('a Broadcast page says « Channel info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Team', isPage: true }))
    await expectSameWords('info.title.channel')
  })

  it('a space says « Space info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Team', isSpace: true }))
    await expectSameWords('info.title.space')
  })

  it('a direct message says « Contact info », as its panel', async () => {
    renderBoth(aRoom({ id: ROOM, name: 'Peer', kind: 'direct' }))
    await expectSameWords('info.title.contact')
  })

  it('in English, no item of the menu still reads « Room info », a group reads « Group info »', async () => {
    mockEnglish = true
    renderBoth(aRoom({ id: ROOM, name: 'Team' }))
    await expectSameWords('Group info')
    const menu = screen.getByRole('menu')
    expect(
      within(menu).queryByRole('menuitem', { name: 'Room info' })
    ).toBeNull()
  })

  it('in English, the channel menu and panel both say « Channel info »', async () => {
    mockEnglish = true
    renderBoth(aRoom({ id: ROOM, name: 'Team', parentSpaceIds: ['!s:test'] }))
    await expectSameWords('Channel info')
  })
})
