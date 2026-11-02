/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomInfo } from '@/domain/message'
import { type SpaceChild } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SpaceLanding } from './SpaceLanding'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/' }),
  useNavigate: () => jest.fn()
}))

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const SPACE = '!space:localhost'

const info: RoomInfo = {
  roomId: SPACE,
  name: 'Team',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

const channel: SpaceChild = {
  roomId: '!general:localhost',
  name: 'General',
  topic: null,
  avatarUrl: null,
  memberCount: 1,
  isSpace: false,
  isJoined: true,
  isJoinable: true
}

function renderLanding(children: readonly SpaceChild[]): void {
  const rooms = new InMemoryRoomManagement()
  rooms.spaceChildren.set(SPACE, [...children])
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [aRoom({ id: SPACE, isSpace: true })]
      })
    ),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <SpaceLanding
          info={info}
          isOpenToAll={false}
          onOpenInfo={() => undefined}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('SpaceLanding', () => {
  it('shows the channels of the space on its card', async () => {
    renderLanding([channel])

    const landing = screen.getByTestId('space-landing')
    expect(await screen.findByTestId('space-channel')).toBeTruthy()
    expect(landing.textContent).toContain('General')
  })

  it('shows no channels card in a space without any', async () => {
    renderLanding([])

    expect(await screen.findByTestId('space-open-info')).toBeTruthy()
    expect(screen.queryByTestId('space-channels')).toBeNull()
  })
})
