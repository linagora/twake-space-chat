/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { IdentityLines } from './IdentityLines'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, vars?: { name: string }) => `${key} ${vars?.name ?? ''}`,
    lang: 'en'
  })
}))

const ROOM = '!room:localhost'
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

it('pins a changed identity, keeps its line, and leaves the assistant alone', async () => {
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  encryption.changedIdentities.add('@bob:localhost')
  encryption.changedIdentities.add('@bot_alice:localhost')
  const roomManagement = new InMemoryRoomManagement()
  roomManagement.members.set(ROOM, [
    member('@bob:localhost', 'Bob'),
    member('@bot_alice:localhost', 'Assistant')
  ])
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement,
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@alice:localhost',
          userId: '@alice:localhost'
        }}
      >
        <IdentityLines roomId={ROOM} myBotId="@bot_alice:localhost" />
      </ChatAppProvider>
    </QueryClientProvider>
  )

  await waitFor(() => {
    expect(encryption.changedIdentities.has('@bob:localhost')).toBe(false)
  })
  // Pinned, and the line stays although the query no longer returns Bob
  expect((await screen.findByTestId('identity-line')).textContent).toContain(
    'Bob'
  )
  await waitFor(() => {
    expect(screen.getAllByTestId('identity-line')).toHaveLength(1)
  })
  expect(encryption.changedIdentities.has('@bot_alice:localhost')).toBe(true)
})
