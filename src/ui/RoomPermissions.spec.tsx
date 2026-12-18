/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { emittedCss } from '@/test/emittedCss'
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

function setup(
  members: RoomMemberDetail[],
  ownPowerLevel = 80,
  levels: { readOnlyLevel: number; defaultLevel: number } = {
    readOnlyLevel: -1,
    defaultLevel: 0
  }
): void {
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(ROOM, members)
  // The user sits at 80: those at 80 and the creator cannot be changed
  rooms.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canSetLevels: true,
    ownPowerLevel,
    ...levels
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

    const heading = await screen.findByRole('heading', {
      name: 'Group admins (1)'
    })
    expect(heading.textContent).toBe('Group admins (1)')
    expect(emittedCss(heading)).toContain('text-transform: uppercase')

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

describe('RoomPermissions, Assign roles, in a Broadcast', () => {
  it('names a follower, who cannot post, Read only and not Member', async () => {
    // The user is a plain member too: Carol is at their level, so her role is
    // greyed and told
    setup(
      [
        member(ME, 'Me', { isReadOnly: true }),
        member('@carol:test', 'Carol', { isReadOnly: true })
      ],
      0,
      { readOnlyLevel: 49, defaultLevel: 0 }
    )

    const dialog = await openAssignRoles()

    expect(within(dialog).getAllByText('Read only').length).toBeGreaterThan(0)
    expect(within(dialog).queryByText('Member')).toBeNull()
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

  const openRoleStep = async (): Promise<HTMLElement> => {
    setup([member(ME, 'Me'), member('@swann:test', 'Swann')], 100)
    const dialog = await openAssignRoles()
    fireEvent.click(await within(dialog).findByText('Swann'))
    fireEvent.click(screen.getByTestId('assign-next'))
    await screen.findByTestId('assign-done')
    return dialog
  }

  it('starts the chips of the picked people at the inset of « Select role » (16 px)', async () => {
    const dialog = await openRoleStep()

    const chips = within(dialog).getByTestId('assign-picked')
    // 2 theme units = 16 px (the e2e measures the pixels)
    const css = emittedCss(chips)
    expect(css).toMatch(/padding-left:\s*calc\(2 \*/)
    expect(css).toMatch(/padding-right:\s*calc\(2 \*/)
    expect(within(chips).getByText('Swann')).toBeTruthy()
  })

  it('gives each role row 8 px above and below', async () => {
    const dialog = await openRoleStep()

    const rows = within(dialog).getAllByTestId('assign-role-row')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      // 1 theme unit = 8 px (the e2e measures the pixels)
      const css = emittedCss(row)
      expect(css).toMatch(/padding-top:\s*var\(--twake-spacing\)/)
      expect(css).toMatch(/padding-bottom:\s*var\(--twake-spacing\)/)
    }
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

  it('tells the sole owner of a room before v12 what the admin cannot do and that they can change the role back', async () => {
    await promoteDan({ isOwner: true, isCreator: false })

    expect(
      await screen.findByText(
        'Dan will be able to manage this room and its members, except for permissions and encryption. You can change their role back at any time.'
      )
    ).toBeTruthy()
    expect(screen.queryByText(/same rights as you/)).toBeNull()
  })

  it('tells the creator of a room v12 that they can change the role back', async () => {
    await promoteDan({ isOwner: true, isCreator: true })

    expect(
      await screen.findByText(
        'Dan will be able to manage this room and its members. As the creator, you can change their role back at any time.'
      )
    ).toBeTruthy()
    expect(screen.queryByText(/same rights as you/)).toBeNull()
  })
})

describe('RoomPermissions, after « Add admin » (#1206)', () => {
  const promoteDan = async (): Promise<void> => {
    setup(
      [
        member(ME, 'Me', { role: 'admin', powerLevel: 100, isOwner: true }),
        member('@dan:test', 'Dan', { role: 'moderator', powerLevel: 50 })
      ],
      100
    )
    fireEvent.click(await screen.findByTestId('role-select'))
    fireEvent.click(await screen.findByTestId('role-admin'))
    fireEvent.click(
      await within(await screen.findByTestId('make-admin-confirm')).findByRole(
        'button',
        { name: 'Admin' }
      )
    )
  }
  const rowOf = async (name: string): Promise<HTMLElement> => {
    const rows = await screen.findAllByTestId('permission-row')
    const row = rows.find(each => within(each).queryByText(name))
    if (!row) throw new Error(`no row for ${name}`)
    return row
  }

  it('lets the owner demote the new admin: their role is still a menu', async () => {
    await promoteDan()

    const dan = await rowOf('Dan')
    expect(await within(dan).findByText('Admin')).toBeTruthy()
    expect(within(dan).getByTestId('role-select')).toBeTruthy()
  })

  it('labels the owner Owner and the new admin Admin, never the same word twice', async () => {
    await promoteDan()
    await within(await rowOf('Dan')).findByText('Admin')

    const me = await rowOf('Me')
    expect(within(me).getByText('Owner')).toBeTruthy()
    expect(within(me).queryByText('Admin')).toBeNull()
  })
})

describe('RoomPermissions, the « Add » button', () => {
  // Feedback 2026-11-18: the button floats over the list, which showed
  // through it
  it('floats on an opaque background, the list never shows through', async () => {
    setup([member(ME, 'Me')])

    const add = await screen.findByTestId('permissions-add')
    const background =
      getComputedStyle(add).getPropertyValue('background-color')
    // « rgba(r, g, b, .25) » or « rgba(var(--c) / 0.25) »: a fraction of opacity
    const alpha = /[,/]\s*([\d.]+)\)$/.exec(background)?.[1]
    expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).not.toContain(background)
    expect(alpha === undefined ? 1 : Number(alpha)).toBe(1)
  })
})
