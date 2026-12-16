/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type RoomInfo } from '@/domain/message'
import { ADMIN_LEVEL, NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

// D946: the info of a room, on a supervised bot account, is read only until
// the room is taken over: no « Edit » of the room.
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
jest.mock('./SharedContent', () => ({ SharedContent: () => null }))
jest.mock('./RoomMembers', () => ({ RoomMembers: () => null }))
jest.mock('./PinnedMessages', () => ({ PinnedMessages: () => null }))
jest.mock('./PageSettings', () => ({ PageSettings: () => null }))
jest.mock('./SpaceChannels', () => ({ SpaceChannels: () => null }))
jest.mock('./JumpToDate', () => ({ JumpToDate: () => null }))
jest.mock('./RoomSearch', () => ({ RoomSearch: () => null }))

const ME = '@me:test'
const ROOM = '!room:test'
const info: RoomInfo = {
  roomId: ROOM,
  name: 'Announcements',
  avatarUrl: null,
  memberCount: 6,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

function setup(isSupervised: boolean): void {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Announcements' })],
    infos: [info],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canInvite: true,
    canEncrypt: true,
    canSetJoinRules: true,
    canEditSettings: true,
    ownPowerLevel: ADMIN_LEVEL
  })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <I18nProvider lang="en">
        <ChatAppProvider
          value={{
            app,
            accountKey: ME,
            userId: ME,
            ...(isSupervised && { isSupervised })
          }}
        >
          <InfoPanel roomId={ROOM} onClose={() => undefined} />
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
}

const panelShown = (): Promise<HTMLElement> =>
  screen.findByRole('heading', { name: 'Announcements' })
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

describe('the info of a room on a supervised bot account, before « Take over »', () => {
  it('offers no « Edit » of the room', async () => {
    setup(true)

    await panelShown()
    await settle()

    expect(screen.queryByTestId('info-edit')).toBeNull()
  })

  it('offers « Edit » to a person (the control of the check above)', async () => {
    setup(false)

    await panelShown()

    expect(await screen.findByTestId('info-edit')).toBeTruthy()
  })
})
