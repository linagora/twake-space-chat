/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type NewRoom } from '@/domain/roomManagement'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { ALPHA, aPerson, renderCreateRoom } from '@/test/renderCreateRoom'
import { withToasts } from '@/test/withToasts'

import { CreateRoomView } from './CreateRoomScreen'
import { type CreateKind } from './createPath'

// What the user sees and what goes out when he makes a group, a feed, a
// space, a voice room or a Broadcast (characterisation: the form as it is)

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

let mockPathname = '/new/feed'
let mockKey = 'default'
let mockSearch = ''
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: mockPathname, key: mockKey }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useParams: () => ({})
}))

beforeEach(() => {
  mockPathname = '/new/feed'
  mockKey = 'default'
  mockSearch = ''
  mockNavigate.mockReset()
  URL.createObjectURL = () => 'blob:picture'
  URL.revokeObjectURL = () => undefined
  // jsdom reads no file
  File.prototype.arrayBuffer = () => Promise.resolve(new ArrayBuffer(1))
})

function show(
  kind: CreateKind,
  options: {
    parentId?: string
    management?: InMemoryRoomManagement
    withToast?: boolean
  } = {}
): InMemoryRoomManagement {
  const view = <CreateRoomView kind={kind} parentId={options.parentId} />
  return renderCreateRoom(options.withToast ? withToasts(view) : view, {
    ...(options.management ? { management: options.management } : {}),
    contacts: [
      aPerson('@bob:localhost', 'Bob'),
      aPerson('@eve:localhost', 'Eve')
    ]
  })
}

const nameField = (): HTMLElement => screen.getByTestId('create-name')
const submit = (): HTMLElement => screen.getByTestId('create-submit')

function typeName(name: string): void {
  fireEvent.change(nameField(), { target: { value: name } })
}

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

async function chooseSpace(name: string): Promise<void> {
  fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))
  fireEvent.click(await screen.findByRole('option', { name }))
}

async function chooseAccess(label: string | RegExp): Promise<void> {
  fireEvent.mouseDown(screen.getByTestId('create-page-access-select'))
  fireEvent.click(await screen.findByRole('option', { name: label }))
}

const switchNamed = (name: RegExp): HTMLInputElement =>
  screen.getByRole('switch', { name })

async function firstPerson(): Promise<HTMLElement> {
  const [first] = await screen.findAllByTestId('create-people-option')
  if (!first) throw new Error('no person option')
  return first
}

describe('the title and the fields of each kind', () => {
  it.each([
    ['feed', 'New feed'],
    ['space', 'New space'],
    ['voice', 'New voice room'],
    ['page', 'New broadcast']
  ] as const)('a new %s is titled « %s »', (kind, title) => {
    show(kind)
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
  })

  it.each(['feed', 'space', 'voice'] as const)(
    'a %s asks for a name, a public switch, a description and a space, without encryption nor broadcast fields',
    kind => {
      show(kind)
      expect(screen.getByRole('textbox', { name: /^Name/ })).toBeTruthy()
      expect(switchNamed(/^Public/)).toBeTruthy()
      expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy()
      expect(screen.getByTestId('create-parent-select')).toBeTruthy()
      expect(screen.queryByRole('switch', { name: /encryption/i })).toBeNull()
      expect(screen.queryByTestId('create-page-access')).toBeNull()
      expect(screen.queryByTestId('create-page-reactions')).toBeNull()
    }
  )

  it('a group, with its people already said, asks for a group name, encryption and a public switch', () => {
    show('group', { parentId: ALPHA })
    expect(screen.getByRole('heading', { name: 'Create a group' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: /^Group name/ })).toBeTruthy()
    expect(switchNamed(/End-to-end encryption/)).toBeTruthy()
    expect(switchNamed(/^Public group/)).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy()
  })

  it('a Broadcast asks for its access, address, space and reactions, and has no public nor encryption switch', () => {
    show('page')
    expect(screen.getByTestId('create-page-access-select')).toBeTruthy()
    expect(screen.getByTestId('create-page-address')).toBeTruthy()
    expect(screen.getByTestId('create-parent-select')).toBeTruthy()
    expect(screen.getByTestId('create-page-reactions')).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByTestId('create-avatar')).toBeTruthy()
  })

  it('the address of a Broadcast is asked for open access only', async () => {
    show('page')
    await chooseAccess('Only people I invite')
    expect(screen.queryByTestId('create-page-address')).toBeNull()
    await chooseAccess(/^Anyone(?!.*(approves|web page))/)
    expect(screen.getByTestId('create-page-address')).toBeTruthy()
  })

  it('a new open Broadcast does not promise a public web page, it is turned on later', async () => {
    show('page')
    fireEvent.mouseDown(screen.getByTestId('create-page-access-select'))
    const options = await screen.findAllByRole('option')
    expect(options.map(o => o.textContent).join(' | ')).not.toMatch(/web page/i)
    options.slice(0, 1).forEach(o => fireEvent.click(o))
    await chooseAccess(/^Anyone(?!.*(approves|web page))/)
    expect(screen.queryByRole('textbox', { name: /public page/i })).toBeNull()
  })

  it('a form is submitted by its « Create » button, which is a submit', () => {
    show('feed')
    expect(submit().textContent).toBe('Create')
    expect(submit().getAttribute('type')).toBe('submit')
    expect(submit().hasAttribute('disabled')).toBe(false)
  })
})

describe('the name', () => {
  it.each(['group', 'feed', 'space', 'page'] as const)(
    'says « This field cannot be empty. » under an empty %s name, sends nothing and puts the cursor in the field',
    async kind => {
      const management = show(kind)
      if (kind === 'group') {
        fireEvent.click(screen.getByTestId('create-group-next'))
      }
      fireEvent.click(submit())
      expect(
        await screen.findByText('This field cannot be empty.')
      ).toBeTruthy()
      expect(management.created).toHaveLength(0)
      expect(document.activeElement).toBe(nameField())
      expect(mockNavigate).not.toHaveBeenCalled()
    }
  )

  it('takes a name of spaces only for an empty one', async () => {
    const management = show('feed')
    typeName('   ')
    fireEvent.click(submit())
    expect(await screen.findByText('This field cannot be empty.')).toBeTruthy()
    expect(management.created).toHaveLength(0)
  })

  it('stops saying it once a name is given and the form is sent again', async () => {
    const management = show('feed')
    fireEvent.click(submit())
    await screen.findByText('This field cannot be empty.')
    typeName('News')
    fireEvent.click(submit())
    await createdRoom(management)
    expect(screen.queryByText('This field cannot be empty.')).toBeNull()
  })

  it('sends the name without the spaces around it', async () => {
    const management = show('feed')
    typeName('  News  ')
    fireEvent.click(submit())
    expect((await createdRoom(management)).name).toBe('News')
  })

  it('refuses a name over 100 characters, in an alert', async () => {
    const management = show('feed')
    typeName('x'.repeat(101))
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. Use a name with 100 characters or less.'
    )
    expect(management.created).toHaveLength(0)
  })

  it('stops typing at 100 characters', () => {
    show('feed')
    expect(nameField().getAttribute('maxLength')).toBe('100')
  })

  it('counts the characters from 80 on, not before', () => {
    show('feed')
    typeName('x'.repeat(79))
    expect(screen.queryByText('79/100')).toBeNull()
    typeName('x'.repeat(80))
    expect(screen.getByText('80/100')).toBeTruthy()
  })

  it('opens with the name that came in the link (?name=)', () => {
    mockSearch = 'name=Spot'
    show('feed')
    expect((nameField() as HTMLInputElement).value).toBe('Spot')
  })
})

describe('what a feed, a space and a voice room send', () => {
  it.each([
    ['feed', 'broadcast'],
    ['space', 'space'],
    ['voice', 'voice']
  ] as const)(
    'a %s goes out as « %s », in the clear and not public, in no space',
    async (kind, sent) => {
      const management = show(kind)
      typeName('Club')
      fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), {
        target: { value: ' About the club ' }
      })
      fireEvent.click(submit())
      const room = await createdRoom(management)
      expect(room).toMatchObject({
        name: 'Club',
        topic: 'About the club',
        kind: sent,
        isPublic: false,
        parentSpaceId: null
      })
      expect(room.isEncrypted).toBeUndefined()
      expect(room.page).toBeUndefined()
    }
  )

  it('is public when the user turns « Public » on', async () => {
    const management = show('feed')
    typeName('Club')
    fireEvent.click(switchNamed(/^Public/))
    fireEvent.click(submit())
    expect((await createdRoom(management)).isPublic).toBe(true)
  })

  it('a new Space comes with its first channel, named like the Space, suggested', async () => {
    const management = show('space')
    typeName('Team')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(management.created).toHaveLength(2)
    })
    expect(management.created[1]).toMatchObject({
      name: 'Team',
      kind: 'discussion',
      isSuggested: true
    })
  })

  it('goes to the room made', async () => {
    show('voice')
    typeName('Lounge')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!new1', {
        replace: true,
        state: { createdRoomId: '!new1' }
      })
    })
  })
})

describe('the space it is made in', () => {
  it('sends the space chosen', async () => {
    const management = show('feed')
    typeName('Club')
    await chooseSpace('Alpha')
    fireEvent.click(submit())
    expect((await createdRoom(management)).parentSpaceId).toBe(ALPHA)
  })

  it('can be taken back to « None »', async () => {
    const management = show('feed')
    typeName('Club')
    await chooseSpace('Alpha')
    fireEvent.mouseDown(screen.getByTestId('create-parent-select'))
    fireEvent.click(await screen.findByTestId('create-parent-none'))
    fireEvent.click(submit())
    expect((await createdRoom(management)).parentSpaceId).toBeNull()
  })

  it('starts in the space the link gives (?parent=)', async () => {
    mockSearch = `parent=${ALPHA}`
    const management = show('feed')
    typeName('Club')
    await waitFor(() => {
      expect(screen.getByTestId('create-parent').getAttribute('value')).toBe(
        ALPHA
      )
    })
    fireEvent.click(submit())
    expect((await createdRoom(management)).parentSpaceId).toBe(ALPHA)
  })

  it('starts in the space of the screen that opened it (parentId)', async () => {
    const management = show('feed', { parentId: ALPHA })
    typeName('Club')
    fireEvent.click(submit())
    expect((await createdRoom(management)).parentSpaceId).toBe(ALPHA)
  })

  it('does not offer a space the user may not add a room to', async () => {
    const management = new InMemoryRoomManagement()
    show('feed', { management })
    fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))
    await screen.findByRole('option', { name: 'Alpha' })
    expect(screen.queryByRole('option', { name: 'Beta' })).toBeNull()
  })
})

describe('a group', () => {
  it('goes out as a discussion', async () => {
    const management = show('group', { parentId: ALPHA })
    typeName('Friends')
    fireEvent.click(submit())
    expect(await createdRoom(management)).toMatchObject({
      kind: 'discussion',
      name: 'Friends',
      isPublic: false
    })
  })

  it('is end-to-end encrypted when the user asks', async () => {
    const management = show('group', { parentId: ALPHA })
    typeName('Friends')
    fireEvent.click(switchNamed(/End-to-end encryption/))
    fireEvent.click(submit())
    const room = await createdRoom(management)
    expect(room.isEncrypted).toBe(true)
    expect(room.isPublic).toBe(false)
  })

  it('is public when the user asks, and then in the clear', async () => {
    const management = show('group', { parentId: ALPHA })
    typeName('Friends')
    fireEvent.click(switchNamed(/^Public group/))
    fireEvent.click(submit())
    const room = await createdRoom(management)
    expect(room.isPublic).toBe(true)
    expect(room.isEncrypted).toBeUndefined()
  })

  it('cannot be public and encrypted: one switch locks the other', () => {
    show('group', { parentId: ALPHA })
    const encrypted = switchNamed(/End-to-end encryption/)
    const isPublic = switchNamed(/^Public group/)
    expect(encrypted.disabled).toBe(false)
    expect(isPublic.disabled).toBe(false)

    fireEvent.click(isPublic)
    expect(encrypted.disabled).toBe(true)
    expect(isPublic.disabled).toBe(false)

    fireEvent.click(isPublic)
    fireEvent.click(encrypted)
    expect(isPublic.disabled).toBe(true)
    expect(encrypted.disabled).toBe(false)

    fireEvent.click(encrypted)
    expect(isPublic.disabled).toBe(false)
  })

  it('opens on its people, the details after « Next »', () => {
    show('group')
    expect(screen.getByRole('heading', { name: 'Add people' })).toBeTruthy()
    expect(screen.queryByTestId('create-name')).toBeNull()
    fireEvent.click(screen.getByTestId('create-group-next'))
    expect(screen.getByRole('heading', { name: 'Create a group' })).toBeTruthy()
    expect(screen.getByTestId('create-name')).toBeTruthy()
  })

  it('goes back from the details to the people, who stay picked', async () => {
    show('group')
    fireEvent.click(await firstPerson())
    expect(screen.getByTestId('create-group-next').textContent).toBe('Next (1)')
    fireEvent.click(screen.getByTestId('create-group-next'))
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(screen.getByRole('heading', { name: 'Add people' })).toBeTruthy()
    expect(screen.getByTestId('create-group-next').textContent).toBe('Next (1)')
  })

  it('goes back from the details by the Cancel button too', () => {
    show('group')
    fireEvent.click(screen.getByTestId('create-group-next'))
    fireEvent.click(screen.getByTestId('create-cancel-button'))
    expect(screen.getByRole('heading', { name: 'Add people' })).toBeTruthy()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('leaves the page from the people step', () => {
    show('group')
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('leaves the page from the people step by the Cancel button', () => {
    show('group')
    fireEvent.click(screen.getByTestId('create-cancel-button'))
    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('skips the people where the link already says what it is for', () => {
    mockSearch = 'name=Friends'
    show('group')
    expect(screen.getByRole('heading', { name: 'Create a group' })).toBeTruthy()
    expect(screen.queryByTestId('create-group-people')).toBeNull()
  })

  it('skips the people in a space (?parent=)', () => {
    mockSearch = `parent=${ALPHA}`
    show('group')
    expect(screen.queryByTestId('create-group-people')).toBeNull()
  })

  it('leaves the page from the details when there was no people step', () => {
    show('group', { parentId: ALPHA })
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('invites the people picked once the group exists', async () => {
    const management = show('group')
    for (const option of await screen.findAllByTestId('create-people-option'))
      fireEvent.click(option)
    fireEvent.click(screen.getByTestId('create-group-next'))
    typeName('Friends')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(management.invited).toHaveLength(2)
    })
    expect(management.invited.map(each => each.userId).sort()).toEqual([
      '@bob:localhost',
      '@eve:localhost'
    ])
    expect(management.invited.every(each => each.roomId === '!new1')).toBe(true)
  })

  it('says in a toast, an error, when people could not be added', async () => {
    const management = new InMemoryRoomManagement()
    management.unknownUsers.add('@bob:localhost')
    show('group', { management, withToast: true })
    fireEvent.click(await firstPerson())
    fireEvent.click(screen.getByTestId('create-group-next'))
    typeName('Friends')
    fireEvent.click(submit())
    expect(
      await screen.findByText(
        'Some people could not be added to “Friends”. Add them again from the info of the group.'
      )
    ).toBeTruthy()
  })
})

describe('the picture', () => {
  const pick = (): void => {
    const file = new File(['x'], 'club.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('create-avatar-input'), {
      target: { files: [file] }
    })
  }

  it('shows the picture chosen before the room is made', () => {
    show('feed')
    pick()
    expect(
      screen
        .getByTestId('create-avatar')
        .querySelector('img')
        ?.getAttribute('src')
    ).toBe('blob:picture')
  })

  it('goes to the room once it exists', async () => {
    const management = show('feed')
    pick()
    typeName('Club')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(management.avatars).toHaveLength(1)
    })
    expect(management.avatars[0]).toMatchObject({
      roomId: '!new1',
      file: { name: 'club.png', mimeType: 'image/png' }
    })
  })

  it('sends none when none was chosen', async () => {
    const management = show('feed')
    typeName('Club')
    fireEvent.click(submit())
    await createdRoom(management)
    expect(management.avatars).toHaveLength(0)
  })

  it('says in a toast when it could not be saved, the room being made', async () => {
    const management = new InMemoryRoomManagement()
    management.saveRoomAvatar = () =>
      Promise.resolve({ ok: false, error: 'forbidden' })
    show('feed', { management, withToast: true })
    pick()
    typeName('Club')
    fireEvent.click(submit())
    expect(
      await screen.findByText(
        'The picture of “Club” could not be saved. Change it from the info of the group.'
      )
    ).toBeTruthy()
    expect(management.created).toHaveLength(1)
  })
})

describe('a Broadcast', () => {
  it('goes out with an open access, an address that follows the name, and reactions', async () => {
    const management = show('page')
    typeName('My Club')
    expect(
      screen.getByTestId<HTMLInputElement>('create-page-address').value
    ).toBe('my-club')
    fireEvent.click(submit())
    const room = await createdRoom(management)
    expect(room).toMatchObject({
      kind: 'page',
      isPublic: false,
      parentSpaceId: null,
      page: { access: 'open', allowsReactions: true, slug: 'my-club' }
    })
    expect(room.isEncrypted).toBeUndefined()
  })

  it('takes the address typed, in lowercase, and keeps it when the name changes', async () => {
    const management = show('page')
    typeName('My Club')
    fireEvent.change(screen.getByTestId('create-page-address'), {
      target: { value: 'The-Club' }
    })
    typeName('Another name')
    expect(
      screen.getByTestId<HTMLInputElement>('create-page-address').value
    ).toBe('the-club')
    fireEvent.click(submit())
    expect((await createdRoom(management)).page?.slug).toBe('the-club')
  })

  it('goes without reactions when the user unchecks them', async () => {
    const management = show('page')
    typeName('Club')
    fireEvent.click(screen.getByTestId('create-page-reactions'))
    fireEvent.click(submit())
    expect((await createdRoom(management)).page?.allowsReactions).toBe(false)
  })

  it.each([
    ['Only people I invite', 'invite'],
    ['Anyone, after an administrator approves', 'approval']
  ] as const)('« %s » goes out as « %s »', async (label, access) => {
    const management = show('page')
    typeName('Club')
    await chooseAccess(label)
    fireEvent.click(submit())
    expect((await createdRoom(management)).page?.access).toBe(access)
  })

  it('goes out in the space chosen', async () => {
    const management = show('page')
    typeName('Club')
    await chooseSpace('Alpha')
    fireEvent.click(submit())
    expect((await createdRoom(management)).parentSpaceId).toBe(ALPHA)
  })

  it('says the address takes lowercase letters, digits and dashes, and sends nothing', async () => {
    const management = show('page')
    typeName('Club')
    fireEvent.change(screen.getByTestId('create-page-address'), {
      target: { value: 'not valid!' }
    })
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The address takes lowercase letters, digits and dashes only.'
    )
    expect(management.created).toHaveLength(0)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('no longer says it once the access does not ask for an address', async () => {
    show('page')
    typeName('Club')
    fireEvent.change(screen.getByTestId('create-page-address'), {
      target: { value: 'not valid!' }
    })
    fireEvent.click(submit())
    await screen.findByRole('alert')
    await chooseAccess('Only people I invite')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says the address is taken', async () => {
    const management = new InMemoryRoomManagement()
    management.failWith('address_taken')
    show('page', { management })
    typeName('Club')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This address is taken: choose another one.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('goes to the room made', async () => {
    show('page')
    typeName('Club')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!new1', {
        replace: true,
        state: { createdRoomId: '!new1' }
      })
    })
  })
})

describe('when the creation fails', () => {
  it.each([
    ['forbidden', 'You are not allowed to do this here.'],
    [
      'request_failed',
      'Creation failed. The server did not accept the request.'
    ]
  ] as const)(
    'says what « %s » means, in an alert, and stays on the form',
    async (error, message) => {
      const management = new InMemoryRoomManagement()
      management.failWith(error)
      show('feed', { management })
      typeName('Club')
      fireEvent.click(submit())
      expect((await screen.findByRole('alert')).textContent).toBe(message)
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(nameField()).toBeTruthy()
    }
  )

  it('says « Something went wrong » when the server cannot be reached', async () => {
    const management = new InMemoryRoomManagement()
    management.saveRoom = () => Promise.reject(new Error('offline'))
    show('feed', { management })
    typeName('Club')
    fireEvent.click(submit())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Creation failed. Something went wrong.'
    )
  })

  it('lets the user try again, and the alert goes away at the new try', async () => {
    const management = new InMemoryRoomManagement()
    const save = management.saveRoom.bind(management)
    let calls = 0
    management.saveRoom = room => {
      calls += 1
      return calls === 1
        ? Promise.resolve({ ok: false, error: 'request_failed' })
        : save(room)
    }
    show('feed', { management })
    typeName('Club')
    fireEvent.click(submit())
    await screen.findByRole('alert')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalled()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('while it is being made', () => {
  it('locks the button until the room exists, then opens it', async () => {
    const management = new InMemoryRoomManagement()
    const save = management.saveRoom.bind(management)
    let release: () => void = () => undefined
    management.saveRoom = room =>
      new Promise(resolve => {
        release = () => {
          resolve(save(room))
        }
      })
    show('feed', { management })
    typeName('Club')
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
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!new1', {
        replace: true,
        state: { createdRoomId: '!new1' }
      })
    })
  })
})

describe('where the page goes', () => {
  it('opens the room in the frame of Twake Space under /embed', async () => {
    mockPathname = '/embed/new/feed'
    show('feed')
    typeName('Club')
    fireEvent.click(submit())
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/embed/rooms/!new1', {
        replace: true,
        state: { createdRoomId: '!new1' }
      })
    })
  })

  it('goes back to the room it was made from (?create=), which the frame keeps', async () => {
    mockPathname = '/embed/rooms/!r:x'
    mockSearch = 'create=feed'
    show('feed')
    typeName('Club')
    fireEvent.click(submit())
    await waitFor(() => {
      // The frame keeps its room; the state names the room made
      expect(mockNavigate).toHaveBeenCalledWith('/embed/rooms/!r:x', {
        replace: true,
        state: { createdRoomId: '!new1' }
      })
    })
  })

  it('Cancel goes to the room list when the page opened here', () => {
    show('feed')
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('Cancel, from a room, goes back to that room', () => {
    mockPathname = '/rooms/!r:x/new/feed'
    show('feed')
    fireEvent.click(screen.getByTestId('create-cancel-button'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r:x')
  })

  it('Cancel, under /embed, goes to the root of the frame', () => {
    mockPathname = '/embed/new/feed'
    show('feed')
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(mockNavigate).toHaveBeenCalledWith('/embed')
  })

  it('Cancel goes one step back in the history when the page was reached from the app', () => {
    mockKey = 'abc123'
    show('feed')
    fireEvent.click(screen.getByTestId('create-cancel'))
    expect(mockNavigate).toHaveBeenCalledWith(-1)
  })

  it('Cancel, from a room (?create=), closes the form and leaves the room open', () => {
    mockPathname = '/rooms/!r:x'
    mockSearch = 'create=feed'
    show('feed')
    fireEvent.click(screen.getByTestId('create-cancel-button'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!r:x', { replace: true })
  })
})
