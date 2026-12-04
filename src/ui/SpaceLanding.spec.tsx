/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomInfo } from '@/domain/message'
import {
  NO_PERMISSIONS,
  type RoomPermissions,
  type SpaceChild
} from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SpaceLanding } from './SpaceLanding'
import { ChatAppProvider } from './chatAppContext'
import { createPath } from './createPath'
import { ToastHost } from './toasts'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/' }),
  useNavigate: () => mockNavigate
}))

jest.mock('./useI18n', () => ({
  // Keys come back as they are, with the count when one is given
  useI18n: () => ({
    t: (key: string, options?: { smart_count?: number }) =>
      options?.smart_count === undefined
        ? key
        : `${key} ${String(options.smart_count)}`,
    lang: 'en'
  })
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

const joinedRoom = (
  roomId: string,
  name: string,
  overrides: Partial<SpaceChild> = {}
): SpaceChild => ({ ...channel, roomId, name, ...overrides })

const joinable: SpaceChild = {
  roomId: '!ideas:localhost',
  name: 'Ideas',
  topic: 'Where we plan the roadmap',
  avatarUrl: null,
  memberCount: 7,
  isSpace: false,
  isJoined: false,
  isJoinable: true
}

const closed: SpaceChild = {
  ...joinable,
  roomId: '!secret:localhost',
  name: 'Secret',
  isJoinable: false
}

const permissionsOf = (
  overrides: Partial<RoomPermissions>
): RoomPermissions => ({ ...NO_PERMISSIONS, ...overrides })

interface Options {
  permissions?: Partial<RoomPermissions>
  description?: string | null
  isOpenToAll?: boolean
  /** Messages of the rooms, as the room list knows them. */
  messages?: Record<string, ReturnType<typeof aMessage>[]>
  unread?: Record<string, number>
  onOpenInfo?: () => void
  /** False: the room list does not know the joined channels yet. */
  isListed?: boolean
}

function renderLanding(
  children: readonly SpaceChild[],
  options: Options = {}
): InMemoryRoomManagement {
  const rooms = new InMemoryRoomManagement()
  rooms.spaceChildren.set(SPACE, [...children])
  rooms.permissions.set(SPACE, permissionsOf(options.permissions ?? {}))
  const known = children
    .filter(child => child.isJoined && options.isListed !== false)
    .map(child =>
      aRoom({ id: child.roomId, name: child.name, parentSpaceIds: [SPACE] })
    )
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [aRoom({ id: SPACE, isSpace: true }), ...known],
        messages: options.messages,
        readStates: Object.entries(options.unread ?? {}).map(
          ([roomId, count]) => ({
            roomId,
            main: {
              unreadCount: count,
              mentionCount: 0,
              latestEventId: '$last'
            },
            threads: []
          })
        )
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
          info={{
            ...info,
            description:
              options.description === undefined ? null : options.description
          }}
          isOpenToAll={options.isOpenToAll ?? false}
          onOpenInfo={options.onOpenInfo ?? (() => undefined)}
        />
        <ToastHost />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return rooms
}

describe('SpaceLanding', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
  })

  it('shows the channels of the space on its page', async () => {
    renderLanding([channel])

    const landing = screen.getByTestId('space-landing')
    expect(await screen.findByTestId('space-channel')).toBeTruthy()
    expect(landing.textContent).toContain('General')
  })

  it('gives the channel rows no menu of the room list', async () => {
    renderLanding([channel])

    await screen.findByTestId('space-channel')
    expect(screen.queryByTestId('room-row-menu')).toBeNull()
  })

  it('shows no channels section in a space without any', async () => {
    renderLanding([])

    expect(await screen.findByTestId('space-open-info')).toBeTruthy()
    expect(screen.queryByTestId('space-channels')).toBeNull()
    expect(screen.queryByTestId('space-joinable')).toBeNull()
  })

  describe('header', () => {
    it('says what the space is, how many members and channels it has', async () => {
      renderLanding([channel, joinable], { description: 'The whole team' })

      const landing = await screen.findByTestId('space-landing')
      await screen.findAllByTestId('space-channel')
      expect(landing.textContent).toContain('Team')
      expect(landing.textContent).toContain('space.private')
      expect(landing.textContent).toContain('info.members 2')
      expect(landing.textContent).toContain('space.channelCount 2')
      expect(landing.textContent).toContain('The whole team')
    })

    it('says « Public space » when anyone may join', async () => {
      renderLanding([channel], { isOpenToAll: true })

      const landing = await screen.findByTestId('space-landing')
      expect(landing.textContent).toContain('space.public')
      expect(landing.textContent).not.toContain('space.private')
    })

    it('offers « Invite » to who may invite, and only to them', async () => {
      renderLanding([channel], { permissions: { canInvite: true } })
      expect(await screen.findByTestId('space-invite')).toBeTruthy()
    })

    it('hides « Invite » from who may not invite', async () => {
      renderLanding([channel])
      await screen.findByTestId('space-channel')
      expect(screen.queryByTestId('space-invite')).toBeNull()
    })

    it('opens the info of the space from the gear', async () => {
      const onOpenInfo = jest.fn()
      renderLanding([channel], { onOpenInfo })

      fireEvent.click(await screen.findByTestId('space-open-info'))

      expect(onOpenInfo).toHaveBeenCalledTimes(1)
    })
  })

  describe('« Add a description »', () => {
    it('is offered to who may edit the space, when it has none, and opens the info', async () => {
      const onOpenInfo = jest.fn()
      renderLanding([channel], {
        permissions: { canEditSettings: true },
        onOpenInfo
      })

      fireEvent.click(await screen.findByTestId('space-add-description'))

      expect(onOpenInfo).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('space-add-description').textContent).toContain(
        'space.addDescription'
      )
    })

    it('is not offered to who may not edit the space', async () => {
      renderLanding([channel])
      await screen.findByTestId('space-channel')
      expect(screen.queryByTestId('space-add-description')).toBeNull()
    })

    it('is not offered when the space has a description', async () => {
      renderLanding([channel], {
        permissions: { canEditSettings: true },
        description: 'Already said'
      })
      await screen.findByTestId('space-channel')
      expect(screen.queryByTestId('space-add-description')).toBeNull()
    })
  })

  describe('« Your channels »', () => {
    it('lists the joined channels only, one row each, with their count in the title', async () => {
      renderLanding([
        channel,
        joinedRoom('!random:localhost', 'Random'),
        joinable,
        closed
      ])

      const section = await screen.findByTestId('space-channels')
      await waitFor(() => {
        expect(within(section).getAllByTestId('space-channel')).toHaveLength(2)
      })
      expect(section.textContent).toContain('space.channels.joined 2')
      expect(section.textContent).toContain('General')
      expect(section.textContent).toContain('Random')
      expect(section.textContent).not.toContain('Ideas')
      expect(screen.getByTestId('space-landing').textContent).not.toContain(
        'Secret'
      )
    })

    it('shows the last message and the unread count the room list shows', async () => {
      renderLanding([channel], {
        messages: {
          [channel.roomId]: [
            aMessage({ id: '$1', text: 'Lunch at noon?', senderName: 'Bob' })
          ]
        },
        unread: { [channel.roomId]: 3 }
      })

      const row = await screen.findByTestId('space-channel')
      await waitFor(() => {
        expect(row.textContent).toContain('Lunch at noon?')
      })
      expect(row.textContent).toContain('Bob')
      expect(within(row).getByTestId('unread-badge').textContent).toBe('3')
    })

    it('opens the channel on a click', async () => {
      renderLanding([channel])

      fireEvent.click(await screen.findByTestId('space-channel'))

      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(channel.roomId)}`
      )
    })

    it('puts « New group » with the title, for who may add channels, and opens Create in the space', async () => {
      renderLanding([channel], { permissions: { canAddChildren: true } })

      const section = await screen.findByTestId('space-channels')
      const button = within(section).getByTestId('space-create-channel')
      fireEvent.click(button)

      expect(mockNavigate).toHaveBeenCalledWith(
        createPath('group', '/', { parent: SPACE })
      )
    })

    it('hides « New group » from who may not add channels', async () => {
      renderLanding([channel])
      await screen.findByTestId('space-channel')
      expect(screen.queryByTestId('space-create-channel')).toBeNull()
    })

    it('still offers « New group » when the user is in none of the channels yet', async () => {
      renderLanding([joinable], { permissions: { canAddChildren: true } })

      const section = await screen.findByTestId('space-channels')

      expect(within(section).getByTestId('space-create-channel')).toBeTruthy()
      expect(within(section).queryAllByTestId('space-channel')).toHaveLength(0)
    })
  })

  describe('« To join »', () => {
    it('lists the channels to join with their topic and member count, and the others not', async () => {
      renderLanding([channel, joinable, closed])

      const section = await screen.findByTestId('space-joinable')
      const rows = within(section).getAllByTestId('space-joinable-channel')
      expect(rows).toHaveLength(1)
      expect(section.textContent).toContain('space.channels.joinable 1')
      const row = within(section).getByTestId('space-joinable-channel')
      expect(row.textContent).toContain('Ideas')
      expect(row.textContent).toContain('Where we plan the roadmap')
      expect(row.textContent).toContain('7')
      expect(within(row).getByTestId('space-join').textContent).toContain(
        'space.join'
      )
      expect(
        within(screen.getByTestId('space-channels')).queryByText('Ideas')
      ).toBeNull()
      expect(screen.getByTestId('space-landing').textContent).not.toContain(
        'Secret'
      )
    })

    it('is absent when every channel is joined', async () => {
      renderLanding([channel])
      await screen.findByTestId('space-channel')
      expect(screen.queryByTestId('space-joinable')).toBeNull()
    })

    it('joins the channel, then opens it', async () => {
      const rooms = renderLanding([channel, joinable])

      fireEvent.click(await screen.findByTestId('space-join'))

      await waitFor(() => {
        expect(rooms.joined).toEqual([joinable.roomId])
      })
      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          `/rooms/${encodeURIComponent(joinable.roomId)}`
        )
      })
    })

    it('opens no room and tells the user when the join is refused', async () => {
      const rooms = renderLanding([joinable])
      rooms.failWith('forbidden')

      fireEvent.click(await screen.findByTestId('space-join'))

      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(rooms.joined).toEqual([])
    })

    it('lets the user try « Join » again after a refusal', async () => {
      const rooms = renderLanding([joinable])
      rooms.failWith('forbidden')

      const button = await screen.findByTestId('space-join')
      fireEvent.click(button)
      await screen.findByRole('alert')

      await waitFor(() => {
        expect((button as HTMLButtonElement).disabled).toBe(false)
      })
    })

    it('joins once when « Join » is clicked again while the first join is pending', async () => {
      const rooms = renderLanding([joinable])
      let finish: () => void = () => undefined
      const pending = new Promise<void>(resolve => {
        finish = resolve
      })
      const saveJoin = rooms.saveJoin.bind(rooms)
      jest.spyOn(rooms, 'saveJoin').mockImplementation(async (...args) => {
        await pending
        return saveJoin(...args)
      })

      const button = await screen.findByTestId('space-join')
      fireEvent.click(button)
      fireEvent.click(button)
      finish()

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledTimes(1)
      })
      expect(rooms.joined).toEqual([joinable.roomId])
    })
  })

  describe('a joined channel the room list does not know yet', () => {
    it('shows as a row with its name, and a click opens it', async () => {
      renderLanding([channel], { isListed: false })

      const row = await screen.findByTestId('space-channel')
      expect(row.textContent).toContain('General')
      fireEvent.click(row)

      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(channel.roomId)}`
      )
    })
  })
})
