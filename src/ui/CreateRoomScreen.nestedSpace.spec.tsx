/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { ALPHA, aPerson, renderCreateRoom } from '@/test/renderCreateRoom'
import { withToasts } from '@/test/withToasts'

import { CreateRoomView } from './CreateRoomScreen'

// Issue #1202 (QA, 2026-11-13): creating a Space too deep in the tree showed
// a wrong error. The need: « This space is nested too deeply. Try creating
// your new space at a higher level. », in a toast, on the form, to try again.

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/new/space', key: 'default' }),
  useSearchParams: () => [new URLSearchParams('')],
  useParams: () => ({})
}))

const MESSAGE =
  'This space is nested too deeply. Try creating your new space at a higher level.'

function showTooDeep(): void {
  const management = new InMemoryRoomManagement()
  management.failWith('space_too_deep' as never)
  renderCreateRoom(
    withToasts(<CreateRoomView kind="space" parentId={ALPHA} />),
    { management, contacts: [aPerson('@bob:localhost', 'Bob')] }
  )
  fireEvent.change(screen.getByTestId('create-name'), {
    target: { value: 'Level 8' }
  })
  fireEvent.click(screen.getByTestId('create-submit'))
}

describe('creating a space nested too deeply', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
  })

  it('says in a toast that it is nested too deeply, and what to do', async () => {
    showTooDeep()
    expect(await screen.findByText(MESSAGE)).toBeTruthy()
  })

  it('stays on the form, to try again higher up', async () => {
    showTooDeep()
    await screen.findByText(MESSAGE)
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('create-name')).toBeTruthy()
  })
})
