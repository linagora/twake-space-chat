/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomUnavailable } from './RoomUnavailable'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function setup(roomId: string): { rooms: InMemoryRoomManagement } {
  const rooms = new InMemoryRoomManagement()
  rooms.publicRooms = [
    {
      roomId: '!general',
      alias: '#general:localhost',
      name: 'General',
      topic: 'Everything else',
      memberCount: 3,
      access: 'open',
      kind: 'channel'
    }
  ]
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
        <RoomUnavailable roomId={roomId} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { rooms }
}

describe('RoomUnavailable, a link by address', () => {
  it('previews a room of the directory and joins it by its id', async () => {
    const { rooms } = setup('#general:localhost')

    expect(await screen.findByText('General')).toBeTruthy()
    expect(screen.getByText('Everything else')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'switcher.join' }))

    await waitFor(() => {
      expect(rooms.joined).toEqual(['!general'])
    })
  })

  it('offers to join an address the directory does not list', async () => {
    const { rooms } = setup('#secret:localhost')

    expect(screen.getByText('chat.unavailable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'chat.tryJoin' }))

    await waitFor(() => {
      expect(rooms.joined).toEqual(['#secret:localhost'])
    })
  })
})
