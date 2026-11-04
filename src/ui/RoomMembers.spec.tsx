/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomMembers } from './RoomMembers'
import { ChatAppProvider } from './chatAppContext'

const setSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), setSearchParams]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

describe('RoomMembers', () => {
  it('opens the profile of a member whose e-mail nobody knows', async () => {
    const rooms = new InMemoryRoomManagement('@a:localhost')
    rooms.members.set('!r', [
      {
        userId: '@swann:localhost',
        name: 'Swann',
        avatarUrl: null,
        powerLevel: 0,
        role: 'member',
        isInvited: false
      }
    ] as never)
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
          <RoomMembers roomId="!r" />
        </ChatAppProvider>
      </QueryClientProvider>
    )

    fireEvent.click(await screen.findByTestId('member-open'))

    expect(setSearchParams).toHaveBeenCalledWith({ user: '@swann:localhost' })
  })
})
