/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { levelOfRole } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { AddMembersDialog } from './AddMembersDialog'

// Feed (Room.kind 'broadcast') « Add members » (QA, 2026-11-18): the people
// were invited at the default level, so as readers, and nothing said so; no
// role could be chosen per person. In a broadcast the dialog says « Invite
// readers » and, for who may set levels, each person gets a role: Reader
// (the default level, no level written), Moderator or Admin.

const ROOM = '!feed:localhost'
const BOB = '@bob:other.example'

function stubMatchMedia(): void {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
}

function show(
  props: {
    isBroadcast?: boolean
    canSetLevels?: boolean
    ownPowerLevel?: number
  },
  management = new InMemoryRoomManagement()
): { management: InMemoryRoomManagement; onInvited: jest.Mock } {
  stubMatchMedia()
  const onInvited = jest.fn()
  renderInChatApp(
    <I18nProvider lang="en">
      {withToasts(
        <AddMembersDialog
          roomId={ROOM}
          memberIds={new Set()}
          onClose={() => undefined}
          onInvited={onInvited}
          {...props}
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [], messages: {} }),
    management
  )
  return { management, onInvited }
}

async function checkBob(): Promise<void> {
  fireEvent.change(await screen.findByTestId('add-member-search'), {
    target: { value: BOB }
  })
  fireEvent.click(await screen.findByTestId('add-member-option'))
}

const roleSelect = (): HTMLElement =>
  screen.getByRole('combobox', { name: /^role/i })

function chooseRole(name: string): void {
  fireEvent.mouseDown(roleSelect())
  fireEvent.click(
    within(screen.getByRole('listbox')).getByRole('option', { name })
  )
}

describe('the title and the button of « Add members »', () => {
  it('say « Invite readers » in a broadcast', () => {
    show({ isBroadcast: true })
    expect(screen.getByRole('dialog', { name: 'Invite readers' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Invite' })).toBeTruthy()
    expect(screen.queryByText('Add members')).toBeNull()
  })

  it('stay « Add members » / « Add » anywhere else', () => {
    show({})
    expect(screen.getByRole('dialog', { name: 'Add members' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy()
  })

  it('are in French too', async () => {
    stubMatchMedia()
    renderInChatApp(
      <I18nProvider lang="fr">
        <AddMembersDialog
          roomId={ROOM}
          isBroadcast
          memberIds={new Set()}
          onClose={() => undefined}
          onInvited={() => undefined}
        />
      </I18nProvider>,
      new InMemoryChatRepository({ rooms: [], messages: {} })
    )
    expect(
      await screen.findByRole('dialog', { name: 'Inviter des lecteurs' })
    ).toBeTruthy()
  })
})

describe('the role of each person invited to a broadcast', () => {
  it('is offered to who may set levels, Read-only first', async () => {
    show({ isBroadcast: true, canSetLevels: true, ownPowerLevel: 100 })
    await checkBob()
    expect(roleSelect().textContent).toBe('Read-only')
    fireEvent.mouseDown(roleSelect())
    const options = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map(option => option.textContent)
    expect(options).toEqual(['Read-only', 'Moderator', 'Admin'])
  })

  it('Moderator: invited, then the level of a moderator saved', async () => {
    const { management, onInvited } = show({
      isBroadcast: true,
      canSetLevels: true,
      ownPowerLevel: 100
    })
    await checkBob()
    chooseRole('Moderator')
    fireEvent.click(screen.getByTestId('add-members-submit'))
    await waitFor(() => {
      expect(management.levels).toEqual([
        { roomId: ROOM, userId: BOB, powerLevel: levelOfRole('moderator') }
      ])
    })
    expect(onInvited).toHaveBeenCalled()
  })

  it('Admin: invited, then the level of an admin saved', async () => {
    const { management } = show({
      isBroadcast: true,
      canSetLevels: true,
      ownPowerLevel: 100
    })
    await checkBob()
    chooseRole('Admin')
    fireEvent.click(screen.getByTestId('add-members-submit'))
    await waitFor(() => {
      expect(management.levels).toEqual([
        { roomId: ROOM, userId: BOB, powerLevel: levelOfRole('admin') }
      ])
    })
  })

  it('Read-only (the default): invited, no level written', async () => {
    const { management, onInvited } = show({
      isBroadcast: true,
      canSetLevels: true,
      ownPowerLevel: 100
    })
    await checkBob()
    fireEvent.click(screen.getByTestId('add-members-submit'))
    await waitFor(() => {
      expect(onInvited).toHaveBeenCalled()
    })
    expect(management.levels).toEqual([])
  })

  it('is not offered to who may not set levels', async () => {
    const { management, onInvited } = show({
      isBroadcast: true,
      canSetLevels: false
    })
    await checkBob()
    expect(screen.queryByRole('combobox', { name: /^role/i })).toBeNull()
    fireEvent.click(screen.getByTestId('add-members-submit'))
    await waitFor(() => {
      expect(onInvited).toHaveBeenCalled()
    })
    expect(management.levels).toEqual([])
  })

  it('is not offered outside a broadcast, even to who may set levels', async () => {
    show({ isBroadcast: false, canSetLevels: true, ownPowerLevel: 100 })
    await checkBob()
    expect(screen.queryByRole('combobox', { name: /^role/i })).toBeNull()
  })

  it('failing to save the level: a toast, the invitation stays done', async () => {
    const management = new InMemoryRoomManagement()
    management.saveMemberLevel = () =>
      Promise.resolve({ ok: false, error: 'forbidden' as never })
    const invites: string[] = []
    const invite = management.saveMemberInvite.bind(management)
    management.saveMemberInvite = (roomId, userId) => {
      invites.push(userId)
      return invite(roomId, userId)
    }
    const { onInvited } = show(
      { isBroadcast: true, canSetLevels: true, ownPowerLevel: 100 },
      management
    )
    await checkBob()
    chooseRole('Moderator')
    fireEvent.click(screen.getByTestId('add-members-submit'))
    expect(await screen.findByText(/action failed/i)).toBeTruthy()
    expect(invites).toEqual([BOB])
    expect(onInvited).toHaveBeenCalled()
  })

  it.each([
    [50, ['Read-only', 'Moderator']],
    [80, ['Read-only', 'Moderator', 'Admin']]
  ])(
    'at level %i offers only the roles the user may give: %j',
    async (ownPowerLevel, expected) => {
      show({ isBroadcast: true, canSetLevels: true, ownPowerLevel })
      await checkBob()
      fireEvent.mouseDown(roleSelect())
      expect(
        within(screen.getByRole('listbox'))
          .getAllByRole('option')
          .map(option => option.textContent)
      ).toEqual(expected)
    }
  )
})
