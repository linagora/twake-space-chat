/** @jest-environment jsdom */
// « Members can add channels » in the edit of a space (D950): a switch for the
// owner of the space, nothing for a member or for a channel.
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Room } from '@/domain/room'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { RoomEditPanel } from './RoomEditPanel'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))

const ROOM = '!space:localhost'
const owner = {
  ...NO_PERMISSIONS,
  canEditSettings: true,
  canInvite: true,
  ownPowerLevel: 100
}
const admin = { ...owner, ownPowerLevel: 50 }

function render({
  permissions = owner,
  isSpace = true,
  room = aRoom({ id: ROOM, name: 'Team', isSpace })
}: {
  permissions?: typeof owner
  isSpace?: boolean
  room?: Room
} = {}): InMemoryRoomManagement {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  management.permissions.set(ROOM, permissions)
  renderInChatApp(
    <I18nProvider lang="en">
      {withToasts(
        <RoomEditPanel
          info={{
            roomId: ROOM,
            name: 'Team',
            avatarUrl: null,
            memberCount: 3,
            description: null,
            shareAlias: null,
            notificationLevel: 'all'
          }}
          isDirect={false}
          isSpace={isSpace}
          isEncrypted={false}
          titleKind="group"
          isOpenToAll={false}
          onClose={() => undefined}
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [room], messages: {} }),
    management
  )
  return management
}

const SWITCH = 'space-members-add-channels'
const isOn = (el: HTMLElement): boolean => (el as HTMLInputElement).checked

describe('RoomEditPanel: Members can add channels (D950)', () => {
  it('is offered to the owner of a space, off by default', async () => {
    render()

    const toggle = await screen.findByTestId(SWITCH)
    expect(isOn(toggle)).toBe(false)
    expect(screen.getByText('Members can add channels')).toBeTruthy()
  })

  it('shows on a space whose members already add channels', async () => {
    render({
      room: aRoom({
        id: ROOM,
        name: 'Team',
        isSpace: true,
        membersAddChannels: true
      })
    })

    await waitFor(() => {
      expect(isOn(screen.getByTestId(SWITCH))).toBe(true)
    })
  })

  it('turns on at a click, for the space', async () => {
    const management = render()

    fireEvent.click(await screen.findByTestId(SWITCH))

    await waitFor(() => {
      expect(management.membersAddChannels).toEqual([
        { spaceId: ROOM, enabled: true }
      ])
    })
    expect(isOn(screen.getByTestId(SWITCH))).toBe(true)
  })

  it('turns off at a click when it was on', async () => {
    const management = render({
      room: aRoom({
        id: ROOM,
        name: 'Team',
        isSpace: true,
        membersAddChannels: true
      })
    })
    await waitFor(() => {
      expect(isOn(screen.getByTestId(SWITCH))).toBe(true)
    })

    fireEvent.click(screen.getByTestId(SWITCH))

    await waitFor(() => {
      expect(management.membersAddChannels).toEqual([
        { spaceId: ROOM, enabled: false }
      ])
    })
  })

  it('says what failed and goes back to the real state', async () => {
    const management = render()
    const toggle = await screen.findByTestId(SWITCH)
    management.failWith('forbidden')

    fireEvent.click(toggle)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(isOn(screen.getByTestId(SWITCH))).toBe(false)
  })

  it('is not offered to an admin who is not the owner', async () => {
    render({ permissions: admin })

    await screen.findByTestId('edit-room-topic')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByTestId(SWITCH)).toBeNull()
  })

  it('is not offered in a channel', async () => {
    render({ isSpace: false })

    await screen.findByTestId('edit-room-topic')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByTestId(SWITCH)).toBeNull()
  })
})
