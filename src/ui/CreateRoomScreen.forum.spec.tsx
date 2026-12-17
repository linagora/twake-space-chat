/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type NewRoom } from '@/domain/roomManagement'
import { type InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { ALPHA, renderCreateRoom } from '@/test/renderCreateRoom'

import { CreateRoomView } from './CreateRoomScreen'

/*
 * Need (D949, D187, D208, Clément 2026-12-16): the Create page offers a
 * « Forum » beside the group chat, the feed and the broadcast. Its form asks
 * for a name, a description and a space; the room is in the clear unless the
 * creator asks for encryption. Created, the forum opens, as any new room.
 */

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/new/forum', key: 'k' }),
  useSearchParams: () => [new URLSearchParams()],
  useParams: () => ({})
}))

beforeEach(() => {
  mockNavigate.mockReset()
  URL.createObjectURL = () => 'blob:picture'
  URL.revokeObjectURL = () => undefined
})

const show = (): InMemoryRoomManagement =>
  renderCreateRoom(<CreateRoomView kind={'forum'} />)

async function createdRoom(
  management: InMemoryRoomManagement
): Promise<NewRoom> {
  await waitFor(() => {
    expect(management.created.length).toBeGreaterThan(0)
  })
  const [first] = management.created
  if (!first) throw new Error('nothing created')
  return first
}

describe('the form of a new forum', () => {
  it('is titled « New forum » and asks for a name, a description and a space', () => {
    show()

    expect(screen.getByRole('heading', { name: 'New forum' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: /^Name/ })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy()
    expect(screen.getByTestId('create-parent-select')).toBeTruthy()
  })

  it('creates a room of kind forum, in the clear, in no space', async () => {
    const management = show()

    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Feedback' }
    })
    fireEvent.click(screen.getByTestId('create-submit'))

    expect(await createdRoom(management)).toMatchObject({
      name: 'Feedback',
      kind: 'forum',
      parentSpaceId: null
    })
    expect((await createdRoom(management)).isEncrypted).toBeFalsy()
  })

  it("the encryption is the creator's to ask, and then it goes out", async () => {
    const management = show()
    const encryption = screen.getByRole('switch', {
      name: /End-to-end encryption/
    })
    expect((encryption as HTMLInputElement).checked).toBe(false)

    fireEvent.click(encryption)
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Secret feedback' }
    })
    fireEvent.click(screen.getByTestId('create-submit'))

    expect(await createdRoom(management)).toMatchObject({
      kind: 'forum',
      isEncrypted: true
    })
  })

  it('opens the new forum once it is made', async () => {
    const management = show()

    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Feedback' }
    })
    fireEvent.click(screen.getByTestId('create-submit'))
    await createdRoom(management)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalled()
    })
    const [to] = mockNavigate.mock.calls[0] as [string]
    expect(to).toContain('!new1')
  })

  it('asks for a name before it makes anything, and goes nowhere', async () => {
    const management = show()

    fireEvent.click(screen.getByTestId('create-submit'))

    expect(await screen.findByText('This field cannot be empty.')).toBeTruthy()
    expect(management.created).toHaveLength(0)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('made inside a space it goes under that space', async () => {
    const management = renderCreateRoom(
      <CreateRoomView kind={'forum'} parentId={ALPHA} />
    )

    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Feedback' }
    })
    fireEvent.click(screen.getByTestId('create-submit'))

    expect(await createdRoom(management)).toMatchObject({
      kind: 'forum',
      parentSpaceId: ALPHA
    })
  })

  it('the back arrow cancels and makes nothing', () => {
    const management = show()

    fireEvent.click(screen.getByTestId('create-cancel'))

    expect(management.created).toHaveLength(0)
  })
})
