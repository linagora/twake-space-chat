/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type Result } from '@/domain/result'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ArchiveSettings } from './ArchiveSettings'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({ useNavigate: () => () => undefined }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// Like the account data: the list is what the last forget left
class Rooms extends InMemoryRoomManagement {
  override saveForget(roomId: string): Promise<Result<RoomManagementError>> {
    this.archive = this.archive.filter(room => room.roomId !== roomId)
    return super.saveForget(roomId)
  }
}

function first(id: string): HTMLElement {
  const element = screen.getAllByTestId(id)[0]
  if (!element) throw new Error(id)
  return element
}

function setup(): { rooms: Rooms } {
  const rooms = new Rooms()
  rooms.archive = [
    { roomId: '!a', name: 'Alpha', isDirect: false, leftAt: 2 },
    { roomId: '!b', name: 'Beta', isDirect: false, leftAt: 1 }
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
        <ArchiveSettings />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { rooms }
}

describe('ArchiveSettings forget', () => {
  it('forgets once on a double click of the confirmation', async () => {
    const { rooms } = setup()
    await screen.findByText('Alpha')

    fireEvent.click(first('archive-forget'))
    const confirm = await screen.findByTestId('confirm')
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => {
      expect(screen.queryByText('Alpha')).toBeNull()
    })
    expect(rooms.forgotten).toEqual(['!a'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the focus in the list when the row is gone', async () => {
    setup()
    await screen.findByText('Alpha')

    fireEvent.click(first('archive-forget'))
    fireEvent.click(await screen.findByTestId('confirm'))

    await waitFor(() => {
      expect(screen.queryByText('Alpha')).toBeNull()
    })
    await waitFor(() => {
      expect(
        screen.getByTestId('archive-list').contains(document.activeElement)
      ).toBe(true)
    })
  })

  it('rejoins once on a double click', async () => {
    const { rooms } = setup()
    await screen.findByText('Alpha')

    const rejoin = first('archive-rejoin')
    fireEvent.click(rejoin)
    fireEvent.click(rejoin)

    await waitFor(() => {
      expect(rooms.joined.length).toBeGreaterThan(0)
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(rooms.joined).toEqual(['!a'])
  })
})
