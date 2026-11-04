/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ProfilePanel } from './ProfilePanel'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxcUrl: string | null) => (mxcUrl ? `blob:${mxcUrl}` : null)
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function renderProfile(avatarUrl: string | null = null): void {
  const rooms = new InMemoryRoomManagement('@a:localhost')
  rooms.members.set('!r', [
    {
      userId: '@bob:localhost',
      name: 'Bob',
      avatarUrl,
      powerLevel: 0,
      role: 'member',
      isInvited: false
    }
  ] as never)
  rooms.permissions.set('!r', {
    ...NO_PERMISSIONS,
    canRemove: true,
    ownPowerLevel: 100
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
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
        <ProfilePanel
          roomId="!r"
          userId="@bob:localhost"
          onClose={() => undefined}
          onMention={() => undefined}
        />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('ProfilePanel', () => {
  it('offers to remove a member just before blocking, not first', async () => {
    renderProfile()

    const remove = await screen.findByTestId('profile-remove')
    const block = screen.getByTestId('profile-ignore')
    expect(remove.nextElementSibling).toBe(block)
  })

  it('shows the picture of a member, not their initials', async () => {
    renderProfile('mxc://server/bob')

    await screen.findByTestId('profile-remove')
    await waitFor(() => {
      expect(
        document.querySelector('img[src="blob:mxc://server/bob"]')
      ).not.toBeNull()
    })
  })
})
