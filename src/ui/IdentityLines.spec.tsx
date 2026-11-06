/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'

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
import { refreshAccount } from './queries'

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
  isCreator: false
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

describe('while the room stays open', () => {
  function renderLines(encryption: InMemoryEncryption): {
    refresh: () => Promise<void>
  } {
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.members.set(ROOM, [
      member('@bob:localhost', 'Bob'),
      member('@carol:localhost', 'Carol')
    ])
    const app = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement,
      encryption,
      verification: encryption,
      analytics: new InMemoryAnalytics()
    })
    const queryClient = new QueryClient()
    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <ChatAppProvider
          value={{
            app,
            accountKey: '@alice:localhost',
            userId: '@alice:localhost'
          }}
        >
          <IdentityLines roomId={ROOM} myBotId={null} />
        </ChatAppProvider>
      </QueryClientProvider>
    )
    return {
      // What a sync does to the queries of the account
      refresh: () => act(() => refreshAccount(queryClient, '@alice:localhost'))
    }
  }

  it('adds the line of a member whose identity changes later, the first one kept', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.changedIdentities.add('@bob:localhost')
    const { refresh } = renderLines(encryption)
    await waitFor(() => {
      expect(screen.getAllByTestId('identity-line')).toHaveLength(1)
    })

    encryption.changedIdentities.add('@carol:localhost')
    await refresh()

    await waitFor(() => {
      expect(
        screen.getAllByTestId('identity-line').map(line => line.textContent)
      ).toEqual(['profile.identityLine Bob', 'profile.identityLine Carol'])
    })
    await waitFor(() => {
      expect(encryption.changedIdentities.size).toBe(0)
    })
  })

  it('pins a person once, however often the warnings are read again', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.changedIdentities.add('@bob:localhost')
    // The pin lands late: the warnings still name Bob meanwhile
    const pin = jest
      .spyOn(encryption, 'saveIdentityApproval')
      .mockResolvedValue({ ok: true })
    const { refresh } = renderLines(encryption)
    await screen.findByTestId('identity-line')

    await refresh()
    await refresh()

    await waitFor(() => {
      expect(pin).toHaveBeenCalledTimes(1)
    })
    expect(screen.getAllByTestId('identity-line')).toHaveLength(1)
  })
})
