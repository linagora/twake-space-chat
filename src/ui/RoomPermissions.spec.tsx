/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomPermissions } from './RoomPermissions'
import { ChatAppProvider } from './chatAppContext'

const ME = '@me:test'
const ROOM = '!room:test'

const member = (
  userId: string,
  name: string,
  overrides: Partial<RoomMemberDetail> = {}
): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false,
  ...overrides
})

function setup(members: RoomMemberDetail[], ownPowerLevel = 80): void {
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(ROOM, members)
  // The user sits at 80: those at 80 and the creator cannot be changed
  rooms.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canSetLevels: true,
    ownPowerLevel
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <RoomPermissions roomId={ROOM} onBack={() => undefined} />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

const openAssignRoles = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByTestId('permissions-add'))
  return screen.findByTestId('assign-roles')
}

describe('RoomPermissions, Assign roles', () => {
  it('greys the creator as Owner', async () => {
    setup([
      member(ME, 'Me'),
      member('@carol:test', 'Carol', {
        role: 'admin',
        powerLevel: 100,
        isCreator: true,
        isOwner: true
      })
    ])

    const dialog = await openAssignRoles()

    expect(within(dialog).getByText('Owner')).toBeTruthy()
    expect(within(dialog).queryByText('Admin')).toBeNull()
  })

  it('greys an admin who is not the creator as Admin, never Owner', async () => {
    setup([
      member(ME, 'Me'),
      member('@dan:test', 'Dan', { role: 'admin', powerLevel: 80 })
    ])

    const dialog = await openAssignRoles()

    expect(within(dialog).getAllByText('Admin').length).toBeGreaterThan(0)
    expect(within(dialog).queryByText('Owner')).toBeNull()
  })
})

describe('RoomPermissions, Assign roles, step of the role', () => {
  it('draws a line between the roles only, none after the last one', async () => {
    // At 100 the user may give both roles: moderator and admin
    setup([member(ME, 'Me'), member('@swann:test', 'Swann')], 100)
    const dialog = await openAssignRoles()
    fireEvent.click(await within(dialog).findByText('Swann'))
    fireEvent.click(screen.getByTestId('assign-next'))
    await screen.findByTestId('assign-done')

    expect(
      within(dialog).getAllByTestId(/^assign-(moderator|admin)$/)
    ).toHaveLength(2)
    expect(within(dialog).getAllByRole('separator')).toHaveLength(1)
  })
})

describe('RoomPermissions, promoting an admin', () => {
  const promoteDan = async (me: Partial<RoomMemberDetail>): Promise<void> => {
    setup(
      [
        member(ME, 'Me', { role: 'admin', powerLevel: 100, ...me }),
        member('@dan:test', 'Dan', { role: 'moderator', powerLevel: 50 })
      ],
      100
    )
    fireEvent.click(await screen.findByTestId('role-select'))
    fireEvent.click(await screen.findByTestId('role-admin'))
  }

  it('tells the sole owner of a room before v12 that the admin gets their rights', async () => {
    await promoteDan({ isOwner: true, isCreator: false })

    expect(
      await screen.findByText(/same rights as you in this room/)
    ).toBeTruthy()
    expect(screen.queryByText(/keep the upper hand/)).toBeNull()
  })

  it('tells the creator of a room v12 that they keep the upper hand', async () => {
    await promoteDan({ isOwner: true, isCreator: true })

    expect(await screen.findByText(/keep the upper hand/)).toBeTruthy()
    expect(screen.queryByText(/same rights as you/)).toBeNull()
  })
})
