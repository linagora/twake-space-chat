/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'

import { CreateRoomView } from './CreateRoomScreen'

// A Broadcast is made in a Space as it can be moved to one (D688): the form
// of a Broadcast offers « In the space », and the space chosen goes out with
// the room.

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/new/page', key: 'default' }),
  useSearchParams: () => [new URLSearchParams()],
  useParams: () => ({})
}))

const SPACE = '!alpha:localhost'

function render(): InMemoryRoomManagement {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  management.permissions.set(SPACE, { ...NO_PERMISSIONS, canAddChildren: true })
  renderInChatApp(
    <I18nProvider lang="en">
      <CreateRoomView kind="page" />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: SPACE, name: 'Alpha', isSpace: true })],
      messages: {}
    }),
    management
  )
  return management
}

describe('the form of a new Broadcast, in a Space (D688)', () => {
  it('offers « In the space » with the spaces the user may add to', async () => {
    render()

    fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))

    expect(await screen.findByRole('option', { name: 'Alpha' })).toBeTruthy()
  })

  it('sends the space chosen with the Broadcast', async () => {
    const management = render()
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Club' }
    })
    fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))
    fireEvent.click(await screen.findByRole('option', { name: 'Alpha' }))

    fireEvent.click(screen.getByTestId('create-submit'))

    await waitFor(() => {
      expect(management.created).toHaveLength(1)
    })
    expect(management.created[0]).toMatchObject({
      kind: 'page',
      parentSpaceId: SPACE
    })
  })

  it('stays out of any space when none is chosen', async () => {
    const management = render()
    await screen.findByTestId('create-parent-select')
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Club' }
    })

    fireEvent.click(screen.getByTestId('create-submit'))

    await waitFor(() => {
      expect(management.created).toHaveLength(1)
    })
    expect(management.created[0]?.parentSpaceId).toBeNull()
  })
})
