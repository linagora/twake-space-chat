/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import {
  NO_PERMISSIONS,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomMembers } from './RoomMembers'
import { ChatAppProvider } from './chatAppContext'

const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./AddMembersDialog', () => ({
  AddMembersDialog: ({
    memberIds,
    isBroadcast,
    canSetLevels,
    ownPowerLevel,
    onClose
  }: {
    memberIds: ReadonlySet<string>
    isBroadcast?: boolean
    canSetLevels?: boolean
    ownPowerLevel?: number
    onClose: () => void
  }) => (
    <button
      data-testid="add-dialog"
      data-broadcast={String(isBroadcast === true)}
      data-can-set-levels={String(canSetLevels === true)}
      data-own-power-level={String(ownPowerLevel)}
      onClick={onClose}
    >
      {[...memberIds].join(',')}
    </button>
  )
}))

const ROOM = '!r'
const ME = '@me:localhost'

const aMember = (
  userId: string,
  overrides: Partial<RoomMemberDetail> = {}
): RoomMemberDetail => ({
  userId,
  name: userId,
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

function setup({
  members = [],
  banned = [],
  permissions = {},
  bansEnabled = false,
  isBroadcast = false
}: {
  members?: RoomMemberDetail[]
  banned?: RoomMemberDetail[]
  permissions?: Partial<RoomPermissions>
  bansEnabled?: boolean
  isBroadcast?: boolean
}): InMemoryRoomManagement {
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(ROOM, members)
  rooms.bannedMembers.set(ROOM, banned)
  rooms.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    ownPowerLevel: 100,
    ...permissions
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    bansEnabled
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <RoomMembers roomId={ROOM} isBroadcast={isBroadcast} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return rooms
}

const memberRow = async (name: string): Promise<HTMLElement> => {
  const rows = await screen.findAllByTestId('member')
  const row = rows.find(candidate => candidate.textContent.includes(name))
  if (!row) throw new Error(name)
  return row
}

const localOf = (id: string): string => id.slice(0, id.indexOf(':'))
const serverOf = (id: string): string => id.slice(id.indexOf(':'))

/** The two parts of the id as the row shows them, and the box they share. */
function idParts(
  row: HTMLElement,
  id: string
): { line: HTMLElement; local: HTMLElement; server: HTMLElement } {
  const local = within(row).getByText(localOf(id))
  const server = within(row).getByText(serverOf(id))
  const line = local.parentElement
  if (!line?.contains(server) || line.textContent !== id)
    throw new Error(
      `the row does not show ${id} as its local part, then its server`
    )
  return { line, local, server }
}

/**
 * jsdom draws nothing, so the two lines are read from the styles a browser
 * lays them out with (checked in Chrome on a static page, issue #1205): the
 * box of the id wraps, so the server goes under the local part instead of
 * squeezing it, and both share a line only when both fit.
 */
function expectServerGoesUnder(row: HTMLElement, id: string): void {
  expect(getComputedStyle(idParts(row, id).line).flexWrap).toBe('wrap')
}

/**
 * A part alone wider than the row: one line, no wider than the row, cut by
 * its own ellipsis. Never clipped bare, never pushed out of the row.
 */
function expectOwnEllipsis(part: HTMLElement): void {
  const style = getComputedStyle(part)
  expect(style.overflow).toBe('hidden')
  expect(style.textOverflow).toBe('ellipsis')
  expect(['nowrap', 'pre']).toContain(style.whiteSpace)
  // Held to the width of the row: by a cap, or by shrinking
  expect(
    style.maxWidth === '100%' ||
      (style.minWidth === '0' && style.flexShrink !== '0')
  ).toBe(true)
}

function expectTwoLineId(row: HTMLElement, id: string): void {
  expectServerGoesUnder(row, id)
  const { local, server } = idParts(row, id)
  expectOwnEllipsis(local)
  expectOwnEllipsis(server)
}

describe('RoomMembers', () => {
  beforeEach(() => {
    mockSetSearchParams.mockClear()
  })

  it('opens the profile of a member whose e-mail nobody knows', async () => {
    setup({ members: [aMember('@swann:localhost')] })

    fireEvent.click(await screen.findByTestId('member-open'))

    expect(mockSetSearchParams).toHaveBeenCalledWith({
      user: '@swann:localhost'
    })
  })

  it('makes a member a keyboard button, around a picture and a name', async () => {
    setup({ members: [aMember('@swann:localhost')] })

    const open = await screen.findByTestId('member-open')
    expect(open.getAttribute('role')).toBe('button')
    open.focus()
    fireEvent.keyDown(open, { key: 'Enter' })

    expect(mockSetSearchParams).toHaveBeenCalledWith({
      user: '@swann:localhost'
    })
  })

  it('says what sets a member apart, and nothing for a plain member', async () => {
    setup({
      members: [
        aMember('@plain:localhost'),
        aMember('@invited:localhost', { isInvited: true, powerLevel: 100 }),
        aMember('@silent:localhost', { isReadOnly: true }),
        aMember('@admin:localhost', { powerLevel: 100, role: 'admin' })
      ]
    })

    const plain = await memberRow('@plain:localhost')
    expect(plain.textContent).not.toContain('members.')
    expect((await memberRow('@invited:localhost')).textContent).toContain(
      'members.invited'
    )
    expect((await memberRow('@silent:localhost')).textContent).toContain(
      'members.readOnly'
    )
    expect((await memberRow('@admin:localhost')).textContent).toContain(
      'permissions.admin'
    )
  })

  it('shows the creator as Owner once, and an admin who is not the creator as Admin', async () => {
    setup({
      members: [
        aMember('@alice:localhost', {
          powerLevel: 100,
          role: 'admin',
          isCreator: true,
          isOwner: true
        }),
        aMember('@bob:localhost', { powerLevel: 80, role: 'admin' })
      ]
    })

    const alice = (await memberRow('@alice:localhost')).textContent
    expect(alice).toContain('permissions.owner')
    expect(alice.split('permissions.owner')).toHaveLength(2)
    expect(alice).not.toContain('permissions.admin')
    const bob = (await memberRow('@bob:localhost')).textContent
    expect(bob).toContain('permissions.admin')
    expect(bob).not.toContain('permissions.owner')
  })

  it('keeps a long name on one line, ending in an ellipsis', async () => {
    setup({ members: [aMember('@bob:localhost', { name: 'Bob' })] })

    const name = getComputedStyle(
      within(await memberRow('@bob:localhost')).getByText('Bob')
    )
    expect(name.whiteSpace).toBe('nowrap')
    expect(name.textOverflow).toBe('ellipsis')
  })

  // D632: a row wide enough shows the id cut in its middle, its server whole
  it('cuts a long id in its middle, its server always in view', async () => {
    setup({ members: [aMember('@bob:localhost', { name: 'Bob' })] })

    const row = await memberRow('@bob:localhost')
    // The whole id is still read and found whole
    expect(row.textContent).toContain('@bob:localhost')
    const start = getComputedStyle(within(row).getByText('@bob'))
    expect(start.minWidth).toBe('0')
    expect(start.overflow).toBe('hidden')
    expect(start.textOverflow).toBe('ellipsis')
    expect(start.whiteSpace).toBe('nowrap')
    expect(
      getComputedStyle(within(row).getByText(':localhost')).flexShrink
    ).toBe('0')
  })

  // Issue #1205: in a row narrower than the server of the id, the local part
  // vanished to a stump of « @ » and the server was clipped with no ellipsis.
  // The id then takes two lines, local part first, server under it, each cut
  // at its end as the last resort (D755, completes D632).
  describe.each([
    // The id of the report: hyphens in its server name
    '@tprudentova:space.twake-dev.lin-saas.com',
    // No hyphen anywhere: no place where a browser may break it
    '@tprudentova:space.twakedev.linsaas.example.com'
  ])('the id %s, too long for its row', id => {
    it('puts its server on a second line rather than squeeze its local part', async () => {
      setup({ members: [aMember(id, { name: 'Taisiya' })] })

      expectServerGoesUnder(await memberRow('Taisiya'), id)
    })

    it('cuts its local part by an ellipsis when that part alone is too wide', async () => {
      setup({ members: [aMember(id, { name: 'Taisiya' })] })

      expectOwnEllipsis(idParts(await memberRow('Taisiya'), id).local)
    })

    it('cuts its server by an ellipsis when that part alone is too wide', async () => {
      setup({ members: [aMember(id, { name: 'Taisiya' })] })

      expectOwnEllipsis(idParts(await memberRow('Taisiya'), id).server)
    })

    it('stays whole in the row, local part then server, for a reader and a search of the page', async () => {
      setup({ members: [aMember(id, { name: 'Taisiya' })] })

      const row = await memberRow('Taisiya')
      expect(row.textContent).toContain(id)
      expect(idParts(row, id).line.textContent).toBe(id)
    })

    it.each([
      ['an owner', { role: 'admin', powerLevel: 100, isOwner: true }],
      ['someone invited', { isInvited: true }],
      ['a reader', { isReadOnly: true }]
    ] as const)(
      'takes its two lines beside the label of %s',
      async (_, what) => {
        setup({ members: [aMember(id, { name: 'Taisiya', ...what })] })

        const row = await memberRow('Taisiya')
        // The label is there, after the id
        expect(row.textContent).toMatch(
          /^Taisiya@.+\.com(members|permissions)\./
        )
        expectTwoLineId(row, id)
      }
    )

    it('takes its two lines for a banned person', async () => {
      setup({
        banned: [aMember(id, { name: 'Taisiya' })],
        bansEnabled: true
      })

      expectTwoLineId(await screen.findByTestId('banned-member'), id)
    })
  })

  it('shows no banned section while nobody is banned', async () => {
    setup({
      members: [aMember('@bob:localhost')],
      permissions: { canBan: true },
      bansEnabled: true
    })

    await memberRow('@bob:localhost')
    expect(screen.queryByTestId('banned-members')).toBeNull()
  })

  it('asks the question of the action chosen', async () => {
    setup({
      members: [aMember('@bob:localhost', { name: 'Bob' })],
      permissions: { canRemove: true }
    })

    fireEvent.click(await screen.findByTestId('member-remove'))

    expect(screen.getByRole('dialog').textContent).toContain(
      'members.removeTitle'
    )
  })

  it('removes a member below the user once confirmed', async () => {
    const rooms = setup({
      members: [aMember('@bob:localhost')],
      permissions: { canRemove: true }
    })

    fireEvent.click(await screen.findByTestId('member-remove'))
    expect(screen.getByText('members.removeText')).toBeTruthy()
    fireEvent.click(screen.getByTestId('confirm'))

    await waitFor(() => {
      expect(rooms.removed).toEqual([
        { roomId: ROOM, userId: '@bob:localhost' }
      ])
    })
    await waitFor(() => {
      expect(screen.queryByTestId('member')).toBeNull()
    })
  })

  it('removes nobody when the confirmation is left', async () => {
    const rooms = setup({
      members: [aMember('@bob:localhost')],
      permissions: { canRemove: true }
    })

    fireEvent.click(await screen.findByTestId('member-remove'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('confirm')).toBeNull()
    })
    expect(rooms.removed).toEqual([])
  })

  it('says why a removal failed', async () => {
    const rooms = setup({
      members: [aMember('@bob:localhost')],
      permissions: { canRemove: true }
    })
    rooms.failWith('request_failed')

    fireEvent.click(await screen.findByTestId('member-remove'))
    fireEvent.click(screen.getByTestId('confirm'))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'members.failed'
    )
  })

  it('offers no removal of the user, nor of someone not below', async () => {
    setup({
      members: [
        aMember(ME, { powerLevel: 100 }),
        aMember('@peer:localhost', { powerLevel: 100 })
      ],
      permissions: { canRemove: true, canBan: true },
      bansEnabled: true
    })

    await memberRow('@peer:localhost')
    expect(screen.queryByTestId('member-remove')).toBeNull()
    expect(screen.queryByTestId('member-ban')).toBeNull()
  })

  it('bans once confirmed, where bans are on', async () => {
    const rooms = setup({
      members: [aMember('@bob:localhost')],
      permissions: { canBan: true },
      bansEnabled: true
    })

    fireEvent.click(await screen.findByTestId('member-ban'))
    expect(screen.getByText('members.banText')).toBeTruthy()
    fireEvent.click(screen.getByTestId('confirm'))

    await waitFor(() => {
      expect(rooms.banned).toEqual([{ roomId: ROOM, userId: '@bob:localhost' }])
    })
  })

  it('shows neither ban nor banned people where bans are off', async () => {
    setup({
      members: [aMember('@bob:localhost')],
      banned: [aMember('@out:localhost')],
      permissions: { canBan: true },
      bansEnabled: false
    })

    await memberRow('@bob:localhost')
    expect(screen.queryByTestId('member-ban')).toBeNull()
    expect(screen.queryByTestId('banned-members')).toBeNull()
  })

  it('lets a moderator unban, and opens the profile of a banned person', async () => {
    const rooms = setup({
      banned: [aMember('@out:localhost')],
      permissions: { canBan: true },
      bansEnabled: true
    })

    const row = await screen.findByTestId('banned-member')
    // A banned person is never drawn as the assistant
    expect(row.querySelector('.MuiAvatar-root svg')).toBeNull()
    fireEvent.click(within(row).getByTestId('member-open'))
    expect(mockSetSearchParams).toHaveBeenCalledWith({ user: '@out:localhost' })

    fireEvent.click(within(row).getByRole('button', { name: /unban/i }))
    await waitFor(() => {
      expect(rooms.unbanned).toEqual([
        { roomId: ROOM, userId: '@out:localhost' }
      ])
    })
  })

  it('offers no unban without the right to ban', async () => {
    setup({
      banned: [aMember('@out:localhost')],
      permissions: { canBan: false },
      bansEnabled: true
    })

    const row = await screen.findByTestId('banned-member')
    expect(within(row).queryByRole('button', { name: /unban/i })).toBeNull()
  })

  it('adds members only with the right to, and knows who is there', async () => {
    setup({
      members: [aMember('@bob:localhost')],
      permissions: { canInvite: true }
    })

    const invite = await screen.findByTestId('invite-member')
    expect(screen.queryByTestId('add-dialog')).toBeNull()
    fireEvent.click(invite)
    await memberRow('@bob:localhost')
    const dialog = await screen.findByTestId('add-dialog')
    await waitFor(() => {
      expect(dialog.textContent).toBe('@bob:localhost')
    })
    fireEvent.click(dialog)
    expect(screen.queryByTestId('add-dialog')).toBeNull()
  })

  it('offers no adding without the right to', async () => {
    setup({ members: [aMember('@bob:localhost')] })

    await memberRow('@bob:localhost')
    expect(screen.queryByTestId('invite-member')).toBeNull()
  })

  it('says when Twake Space manages the members', async () => {
    setup({ permissions: { isManagedBySpace: true } })

    expect(await screen.findByTestId('members-from-space')).toBeTruthy()
  })

  describe('the row that adds people', () => {
    it('says « Add members » in a room', async () => {
      setup({ permissions: { canInvite: true } })
      const row = await screen.findByTestId('invite-member')
      expect(row.textContent).toContain('members.add')
      expect(row.textContent).not.toContain('members.inviteReaders')
    })

    it('says « Invite readers » in a broadcast', async () => {
      setup({ isBroadcast: true, permissions: { canInvite: true } })
      const row = await screen.findByTestId('invite-member')
      expect(row.textContent).toContain('members.inviteReaders')
    })

    it('hands the dialog the broadcast and the right to set levels', async () => {
      setup({
        isBroadcast: true,
        permissions: { canInvite: true, canSetLevels: true }
      })
      fireEvent.click(await screen.findByTestId('invite-member'))
      const dialog = await screen.findByTestId('add-dialog')
      expect(dialog.getAttribute('data-broadcast')).toBe('true')
      expect(dialog.getAttribute('data-can-set-levels')).toBe('true')
    })

    it('hands the dialog the power level of the user', async () => {
      setup({
        isBroadcast: true,
        permissions: { canInvite: true, canSetLevels: true, ownPowerLevel: 80 }
      })
      fireEvent.click(await screen.findByTestId('invite-member'))
      const dialog = await screen.findByTestId('add-dialog')
      expect(dialog.getAttribute('data-own-power-level')).toBe('80')
    })
  })
})
