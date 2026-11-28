/** @jest-environment jsdom */
// #1362: the address book of ToM (the whole book, the slowest request of
// ToM) serves the info of a direct room alone, to rename the person there
// (D188, D203). Opening the info of a group asks ToM nothing of it.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@me:test'
const BOB = '@bob:test'

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

const bob: Contact = {
  userId: BOB,
  displayName: 'Bob',
  firstName: 'Bob',
  lastName: '',
  avatarUrl: null,
  emails: [],
  phones: [],
  contactId: 'contact-bob'
}

/** Opens the info of a room; answers how often ToM was asked for its book. */
function openInfo(kind: 'discussion' | 'direct'): () => number {
  stubMediaBrowser()
  const roomId = kind === 'direct' ? '!dm:test' : '!group:test'
  const info: RoomInfo = {
    roomId,
    name: kind === 'direct' ? 'Bob' : 'Perf history',
    ...(kind === 'direct' ? { directUserId: BOB } : {}),
    avatarUrl: null,
    memberCount: kind === 'direct' ? 2 : 3,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  }
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: roomId, name: info.name, kind })],
    infos: [info],
    messages: { [roomId]: [] }
  })
  repository.syncState = 'ready'
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(
    roomId,
    kind === 'direct'
      ? [member(ME, 'Me'), member(BOB, 'Bob')]
      : [member(ME, 'Me'), member(BOB, 'Bob'), member('@carol:test', 'Carol')]
  )
  rooms.permissions.set(roomId, NO_PERMISSIONS)
  const directory = new InMemoryDirectory({ contacts: [bob] })
  const bookReads = jest.spyOn(directory, 'fetchAddressBook')
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    directory
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <InfoPanel roomId={roomId} onClose={() => undefined} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return () => bookReads.mock.calls.length
}

describe('InfoPanel and the address book of ToM (#1362)', () => {
  it('opening the info of a group asks ToM for no address book', async () => {
    const bookReads = openInfo('discussion')

    // The pane is drawn and its members read: every query it starts is out
    await screen.findByTestId('info-search')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(bookReads()).toBe(0)
  })

  it('opening the info of a direct room still reads the book, to rename the person there', async () => {
    const bookReads = openInfo('direct')

    await waitFor(() => {
      expect(bookReads()).toBeGreaterThan(0)
    })
  })
})
