/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ArchivedRoom } from '@/domain/roomArchive'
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

function setup(
  roomId: string,
  via: readonly string[] = [],
  ban?: ArchivedRoom['ban'],
  /** The rooms the user asked to join before (knock). */
  knocked: readonly string[] = []
): { rooms: InMemoryRoomManagement } {
  const rooms = new InMemoryRoomManagement()
  rooms.knocked.push(...knocked)
  // The rooms the homeserver can describe, its own or of another server
  rooms.publicRooms = [
    {
      roomId: '!general',
      alias: '#general:localhost',
      name: 'General',
      topic: 'Everything else',
      memberCount: 3,
      access: 'open',
      kind: 'channel'
    },
    {
      roomId: '!docs',
      alias: '#docs-official:matrix.org',
      name: 'Docs - Collaborative Text Editing',
      topic: null,
      memberCount: 654,
      access: 'open',
      kind: 'channel'
    },
    {
      roomId: '!club',
      alias: '#club:localhost',
      name: 'Club',
      topic: null,
      memberCount: 2,
      access: 'approval',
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
        <RoomUnavailable roomId={roomId} via={via} ban={ban} />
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

  it('previews a room of another server and joins it through the link', async () => {
    const { rooms } = setup('#docs-official:matrix.org', ['matrix.org'])

    expect(
      await screen.findByText('Docs - Collaborative Text Editing')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'switcher.join' }))

    await waitFor(() => {
      expect(rooms.joined).toEqual(['!docs'])
    })
    expect(rooms.joinedVia).toEqual([['matrix.org']])
    expect(screen.queryByRole('alert')).toBeNull()
    // Joined: no second join while the room comes, maybe slowly over federation
    await waitFor(() => {
      expect(
        screen
          .getByRole('button', { name: 'switcher.join' })
          .hasAttribute('disabled')
      ).toBe(true)
    })
  })

  it('offers to join an address no server describes', async () => {
    const { rooms } = setup('#secret:localhost')

    // The server answers alike for a private room and a missing one
    expect(await screen.findByText('chat.privateOrMissing')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'chat.tryJoin' }))

    await waitFor(() => {
      expect(rooms.joined).toEqual(['#secret:localhost'])
    })
  })
})

describe('RoomUnavailable, what stops a join', () => {
  it('asks to join a room on approval, then says it asked', async () => {
    const { rooms } = setup('#club:localhost')

    fireEvent.click(await screen.findByRole('button', { name: 'switcher.ask' }))

    expect((await screen.findByRole('status')).textContent).toBe(
      'switcher.asked'
    )
    expect(rooms.knocked).toEqual(['!club'])
    expect(rooms.joined).toEqual([])
  })

  it('still says it asked when the user comes back to the link', async () => {
    setup('#club:localhost', [], undefined, ['!club'])

    expect((await screen.findByRole('status')).textContent).toBe(
      'switcher.asked'
    )
    expect(screen.queryByRole('button', { name: 'switcher.ask' })).toBeNull()
  })

  it('says when the join fails', async () => {
    const { rooms } = setup('#general:localhost')
    rooms.failWith('forbidden')

    fireEvent.click(
      await screen.findByRole('button', { name: 'switcher.join' })
    )

    expect((await screen.findByRole('alert')).textContent).toBe(
      'chat.joinFailed'
    )
  })

  it('says when the request to join fails, and lets the user ask again', async () => {
    const { rooms } = setup('#club:localhost')
    rooms.failWith('forbidden')

    fireEvent.click(await screen.findByRole('button', { name: 'switcher.ask' }))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'chat.joinFailed'
    )
    expect(screen.getByRole('button', { name: 'switcher.ask' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(rooms.knocked).toEqual([])
  })

  it('tells a banned user who banned them and why, with no join', () => {
    setup('#general:localhost', [], { by: 'Bob', reason: 'spam' })

    expect(screen.getByText('chat.bannedBy')).toBeTruthy()
    expect(screen.getByText('chat.bannedReason')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('tells a banned user they were banned, without a name nor a reason', () => {
    setup('#general:localhost', [], { by: null, reason: null })

    expect(screen.getByText('chat.banned')).toBeTruthy()
    expect(screen.queryByText('chat.bannedReason')).toBeNull()
  })
})
