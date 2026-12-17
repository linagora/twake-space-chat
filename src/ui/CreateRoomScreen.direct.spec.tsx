/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { aPerson, renderCreateRoom } from '@/test/renderCreateRoom'

import { CreateRoomView } from './CreateRoomScreen'

// A new direct message: the person first, the room on « Create »

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

let mockPathname = '/new/direct'
let mockSearch = ''
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: mockPathname, key: 'default' }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useParams: () => ({})
}))

beforeEach(() => {
  mockPathname = '/new/direct'
  mockSearch = ''
  mockNavigate.mockReset()
})

function show(
  management = new InMemoryRoomManagement()
): InMemoryRoomManagement {
  return renderCreateRoom(<CreateRoomView kind="direct" />, {
    management,
    contacts: [
      aPerson('@bob:localhost', 'Bob'),
      aPerson('@eve:localhost', 'Eve')
    ]
  })
}

const submit = (): HTMLElement => screen.getByTestId('create-submit')

async function pick(name: string): Promise<void> {
  const rows = await screen.findAllByTestId('create-person-option')
  const row = rows.find(each => each.textContent.includes(name))
  if (!row) throw new Error(`no row for ${name}`)
  fireEvent.click(row)
}

describe('a new direct message', () => {
  it('is titled « New direct message » and asks for a person, nothing else', () => {
    show()
    expect(
      screen.getByRole('heading', { name: 'New direct message' })
    ).toBeTruthy()
    expect(screen.getByTestId('create-person-search')).toBeTruthy()
    expect(screen.queryByTestId('create-name')).toBeNull()
    expect(screen.queryByTestId('create-avatar')).toBeNull()
    expect(screen.queryByTestId('create-parent-select')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('offers the contacts, to pick one', async () => {
    show()
    const rows = await screen.findAllByTestId('create-person-option')
    expect(rows.map(row => row.textContent).join(' ')).toContain('Bob')
    expect(rows.map(row => row.textContent).join(' ')).toContain('Eve')
  })

  it('cannot be created before a person is picked', () => {
    show()
    expect(submit().hasAttribute('disabled')).toBe(true)
  })

  it('sends nothing, if the form is submitted without a person', () => {
    const management = show()
    const form = submit().closest('form')
    if (!form) throw new Error('no form')
    fireEvent.submit(form)
    expect(management.directWith).toHaveLength(0)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('can be created once a contact is picked', async () => {
    show()
    await pick('Bob')
    expect(submit().hasAttribute('disabled')).toBe(false)
  })

  it('opens the direct room with the contact picked', async () => {
    const management = show()
    await pick('Bob')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent('!dm-@bob:localhost')}`,
        { replace: true, state: { createdRoomId: '!dm-@bob:localhost' } }
      )
    })
    expect(management.directWith).toEqual(['@bob:localhost'])
    expect(management.created).toHaveLength(0)
  })

  it('opens it under /embed in the frame of Twake Space', async () => {
    mockPathname = '/embed/new/direct'
    show()
    await pick('Eve')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/embed/rooms/${encodeURIComponent('!dm-@eve:localhost')}`,
        { replace: true, state: { createdRoomId: '!dm-@eve:localhost' } }
      )
    })
  })

  it('goes back to the room it was made from (?create=)', async () => {
    mockPathname = '/rooms/!r:x'
    mockSearch = 'create=direct'
    show()
    await pick('Bob')
    fireEvent.click(submit())
    await waitFor(() => {
      // The room on screen stays the one Create was opened from; the state
      // names the room made
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r:x', {
        replace: true,
        state: { createdRoomId: '!dm-@bob:localhost' }
      })
    })
  })

  it('takes a Matrix id typed in full', async () => {
    const management = show()
    fireEvent.change(screen.getByTestId('create-person-search'), {
      target: { value: '@carol:localhost' }
    })
    await pick('@carol:localhost')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(management.directWith).toEqual(['@carol:localhost'])
    })
  })

  it('stays disabled for a text that is no Matrix id', () => {
    show()
    fireEvent.change(screen.getByTestId('create-person-search'), {
      target: { value: 'carol' }
    })
    expect(screen.queryByText('@carol:localhost')).toBeNull()
    expect(submit().hasAttribute('disabled')).toBe(true)
  })

  it('keeps one person: picking another replaces the first', async () => {
    const management = show()
    await pick('Bob')
    await pick('Eve')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(management.directWith).toEqual(['@eve:localhost'])
    })
  })

  it('picking the person again takes her back, and « Create » locks again', async () => {
    show()
    await pick('Bob')
    await pick('Bob')
    expect(submit().hasAttribute('disabled')).toBe(true)
  })

  it('says when no account answers to the Matrix id, and stays', async () => {
    const management = new InMemoryRoomManagement()
    management.unknownUsers.add('@bob:localhost')
    show(management)
    await pick('Bob')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. No account found for this Matrix ID.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says when the server of the person does not answer, and stays', async () => {
    const management = new InMemoryRoomManagement()
    management.unreachableUsers.add('@bob:localhost')
    show(management)
    await pick('Bob')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. Couldn’t reach this person’s server. Check their Matrix ID or try again later.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says the server refused', async () => {
    const management = new InMemoryRoomManagement()
    management.failWith('request_failed')
    show(management)
    await pick('Bob')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. The server did not accept the request.'
    )
  })

  it('says « Something went wrong » when the call fails', async () => {
    const management = new InMemoryRoomManagement()
    management.saveDirectRoom = () => Promise.reject(new Error('offline'))
    show(management)
    await pick('Bob')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. Something went wrong.'
    )
  })

  it('locks the button while the room is being made', async () => {
    const management = new InMemoryRoomManagement()
    const save = management.saveDirectRoom.bind(management)
    let release: () => void = () => undefined
    management.saveDirectRoom = (userId, options) =>
      new Promise(resolve => {
        release = () => {
          resolve(save(userId, options))
        }
      })
    show(management)
    await pick('Bob')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(submit().hasAttribute('disabled')).toBe(true)
    })
    expect(mockNavigate).not.toHaveBeenCalled()
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalled()
    })
  })

  it('Cancel leaves the page, by the arrow and by the button', () => {
    show()
    fireEvent.click(screen.getByTestId('create-cancel'))
    fireEvent.click(screen.getByTestId('create-cancel-button'))
    expect(mockNavigate).toHaveBeenCalledTimes(2)
    expect(mockNavigate).toHaveBeenNthCalledWith(1, '/')
    expect(mockNavigate).toHaveBeenNthCalledWith(2, '/')
  })
})
