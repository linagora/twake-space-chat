/** @jest-environment jsdom */
// « Who can join » of the edit of a room stays for the one who may change the
// join rule (D516), even when every member now reads the access line of the
// info (Clément, 2026-11-17): non-regression.
import { fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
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

const ROOM = '!room:localhost'

function render(
  canSetJoinRules: boolean,
  canSetListing = true
): InMemoryRoomManagement {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  management.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canEditSettings: true,
    canSetJoinRules,
    canSetListing
  })
  renderInChatApp(
    <I18nProvider lang="en">
      {withToasts(
        <RoomEditPanel
          info={{
            roomId: ROOM,
            name: 'Dev',
            avatarUrl: null,
            memberCount: 2,
            description: null,
            shareAlias: null,
            notificationLevel: 'all'
          }}
          isDirect={false}
          isSpace={false}
          isEncrypted={false}
          titleKind="group"
          isOpenToAll={false}
          onClose={() => undefined}
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM, name: 'Dev' })],
      messages: {}
    }),
    management
  )
  return management
}

describe('RoomEditPanel: Who can join', () => {
  it('is offered to the one who may change the join rule', async () => {
    render(true)

    expect(await screen.findByText('Who can join')).toBeTruthy()
  })

  it('is not offered to a member who may not', async () => {
    render(false)

    await screen.findByTestId('edit-room-topic')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByText('Who can join')).toBeNull()
  })
})

describe('RoomEditPanel: In directory', () => {
  it('is offered to who may change the listing of the room', async () => {
    render(true, true)

    expect(await screen.findByTestId('edit-room-listed')).toBeTruthy()
  })

  it('is not offered below the level of the canonical alias, Who can join stays', async () => {
    render(true, false)

    expect(await screen.findByText('Who can join')).toBeTruthy()
    expect(screen.queryByTestId('edit-room-listed')).toBeNull()
  })

  it('is hidden, with a notice, once the server refuses to list the room', async () => {
    const management = render(true, true)
    fireEvent.click(await screen.findByTestId('edit-room-listed'))
    management.failWith('listing_refused')

    fireEvent.click(screen.getByTestId('edit-room-save'))

    expect(
      (await screen.findAllByText(/server does not allow .*directory/i)).length
    ).toBeGreaterThan(0)
    expect(screen.queryByTestId('edit-room-listed')).toBeNull()
    // The rest of the access stays
    expect(screen.getByText('Who can join')).toBeTruthy()
  })
})
