/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, type ReactElement } from 'react'

import { I18nProvider } from '@/app/i18n'
import { type Room } from '@/domain/room'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { RoomEditPanel } from './RoomEditPanel'

// « Move to a Space » in the edit of a room. Assumed contract: a button named
// « Move to a Space » (test id `edit-room-move`) opens a dialog of the same
// name holding `role="tree"` with a `role="treeitem"` per space (`aria-level`
// = depth + 1, `aria-current="true"` on the current parent) and a « No space »
// treeitem. Choosing one moves at once and closes the dialog.

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))

const ROOM = '!room:localhost'
const space = (id: string, name: string, parentSpaceIds: string[] = []): Room =>
  aRoom({ id, name, isSpace: true, parentSpaceIds })

const canAdd = { ...NO_PERMISSIONS, canAddChildren: true }
const editor = { ...NO_PERMISSIONS, canEditSettings: true }

function render({
  room = aRoom({ id: ROOM, name: 'Dev', parentSpaceIds: ['!b'] }),
  permissions = editor,
  isDirect = false,
  isSpace = false,
  strict = false,
  addable = ['!a', '!b', '!d'],
  pending = [],
  isListed = true
}: {
  room?: Room
  permissions?: typeof editor
  isDirect?: boolean
  isSpace?: boolean
  strict?: boolean
  addable?: string[]
  /** Rooms whose rights have not come back yet */
  pending?: string[]
  /** False while the room is not in the room list yet */
  isListed?: boolean
} = {}): InMemoryRoomManagement {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const repository = new InMemoryChatRepository({
    rooms: [
      space('!a', 'Alpha'),
      space('!b', 'Beta', ['!a']),
      space('!c', 'Gamma'),
      space('!d', 'Delta'),
      ...(isListed ? [room] : [])
    ],
    messages: {}
  })
  const management = new InMemoryRoomManagement()
  management.permissions.set(ROOM, permissions)
  for (const id of addable) management.permissions.set(id, canAdd)
  const fetchPermissions = management.fetchPermissions.bind(management)
  management.fetchPermissions = id =>
    pending.includes(id) ? new Promise(() => undefined) : fetchPermissions(id)
  // Gamma: the user may not add children
  const Wrap = strict
    ? StrictMode
    : ({ children }: { children: ReactElement }) => children
  renderInChatApp(
    <Wrap>
      <I18nProvider lang="en">
        {withToasts(
          <RoomEditPanel
            info={{
              roomId: ROOM,
              name: room.name,
              avatarUrl: null,
              memberCount: 2,
              description: null,
              shareAlias: null,
              notificationLevel: 'all'
            }}
            isDirect={isDirect}
            isSpace={isSpace}
            isEncrypted={false}
            titleKind="group"
            isOpenToAll={false}
            onClose={() => undefined}
          />
        )}
      </I18nProvider>
    </Wrap>,
    repository,
    management
  )
  return management
}

const button = (): HTMLElement =>
  screen.getByRole('button', { name: 'Move to a Space' })
const open = async (): Promise<HTMLElement> => {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Move to a Space' })
  )
  return screen.findByRole('dialog', { name: 'Move to a Space' })
}

describe('RoomEditPanel: Move to a Space', () => {
  it('offers the button to someone who may edit a group', async () => {
    render()

    expect(await screen.findByTestId('edit-room-move')).toBe(button())
  })

  it('offers it for a Broadcast page, and its dialog opens', async () => {
    render({ room: aRoom({ id: ROOM, name: 'News', isPage: true }) })

    const dialog = await open()

    expect(within(dialog).getByRole('treeitem', { name: 'Delta' })).toBeTruthy()
  })

  it.each([
    ['a direct chat', { isDirect: true }],
    ['a space', { isSpace: true }],
    [
      'a room managed by Twake Space',
      { permissions: { ...editor, isManagedBySpace: true } }
    ],
    ['someone who may not edit the room', { permissions: NO_PERMISSIONS }]
  ])('does not offer it for %s', async (_label, props) => {
    render(props)

    await screen.findByTestId('edit-room')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Move to a Space' })
      ).toBeNull()
    })
  })

  it('lists only the spaces where children may be added, sub-spaces indented, the current one marked', async () => {
    render()

    const dialog = await open()

    const expected = [
      ['Alpha', '1'],
      ['Beta', '2'],
      ['Delta', '1']
    ]
    const spaces = expected.map(([name]) =>
      within(dialog).getByRole('treeitem', { name })
    )
    expect(within(dialog).getAllByRole('treeitem')).toEqual([
      ...spaces,
      within(dialog).getByRole('treeitem', { name: 'No space' })
    ])
    expect(spaces.map(item => item.getAttribute('aria-level'))).toEqual(
      expected.map(([, level]) => level)
    )
    expect(within(dialog).queryByRole('treeitem', { name: 'Gamma' })).toBeNull()
    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'Beta' })
        .getAttribute('aria-current')
    ).toBe('true')
    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'Alpha' })
        .getAttribute('aria-current')
    ).not.toBe('true')
    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'No space' })
        .getAttribute('aria-level')
    ).toBe('1')
  })

  it('moves the room to the space picked, and closes the list', async () => {
    const management = render()
    const dialog = await open()

    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Delta' }))

    await waitFor(() => {
      expect(management.moves).toEqual([{ roomId: ROOM, spaceId: '!d' }])
    })
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Move to a Space' })
      ).toBeNull()
    })
  })

  it('takes the room out of its space with « No space »', async () => {
    const management = render()
    const dialog = await open()

    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'No space' }))

    await waitFor(() => {
      expect(management.moves).toEqual([{ roomId: ROOM, spaceId: null }])
    })
  })

  it('says a refusal in a toast, not in the dialog', async () => {
    const management = render()
    const dialog = await open()
    management.failWith('forbidden')

    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Delta' }))

    expect(
      await screen.findByText(/You are not allowed to do this here/)
    ).toBeTruthy()
    expect(within(dialog).queryByRole('alert')).toBeNull()
    expect(within(dialog).queryByText(/You are not allowed/)).toBeNull()
  })

  it('closes with Escape and moves nothing', async () => {
    const management = render()
    await open()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Move to a Space' })
      ).toBeNull()
    })
    expect(management.moves).toEqual([])
  })

  it('marks « No space » as the current one for a room in no space', async () => {
    render({ room: aRoom({ id: ROOM, name: 'Dev' }) })
    const dialog = await open()

    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'No space' })
        .getAttribute('aria-current')
    ).toBe('true')
    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'Delta' })
        .getAttribute('aria-current')
    ).not.toBe('true')
  })

  it('does not mark « No space » while the room is in a space', async () => {
    render()
    const dialog = await open()

    expect(
      within(dialog)
        .getByRole('treeitem', { name: 'No space' })
        .getAttribute('aria-current')
    ).not.toBe('true')
  })

  it('offers nothing to a room in no space when there is no space to go to', async () => {
    render({ room: aRoom({ id: ROOM, name: 'Dev' }), addable: [] })

    await screen.findByTestId('edit-room')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Move to a Space' })
      ).toBeNull()
    })
  })

  it('still lets a room in a space leave it when it has no other space to go to', async () => {
    const management = render({ addable: [] })
    const dialog = await open()

    expect(within(dialog).getAllByRole('treeitem')).toHaveLength(1)
    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'No space' }))

    await waitFor(() => {
      expect(management.moves).toEqual([{ roomId: ROOM, spaceId: null }])
    })
  })

  it('takes a second click for nothing while the first move is under way', async () => {
    const management = render()
    const dialog = await open()

    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Delta' }))
    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Alpha' }))

    await waitFor(() => {
      expect(management.moves).toEqual([{ roomId: ROOM, spaceId: '!d' }])
    })
  })

  it('leaves the rows usable after a refusal, so that the user can try again', async () => {
    const management = render()
    const dialog = await open()
    management.failWith('forbidden')

    fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Delta' }))
    await screen.findByText(/You are not allowed to do this here/)

    for (const row of within(dialog).getAllByRole('treeitem')) {
      expect(row.getAttribute('aria-disabled')).not.toBe('true')
    }
  })

  it('keeps the refusal on screen until the user closes it', async () => {
    jest.useFakeTimers({ advanceTimers: true })
    try {
      const management = render()
      const dialog = await open()
      management.failWith('forbidden')

      fireEvent.click(within(dialog).getByRole('treeitem', { name: 'Delta' }))
      await screen.findByText(/You are not allowed to do this here/)
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000)
      })

      expect(
        screen.queryByText(/You are not allowed to do this here/)
      ).not.toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('shows the name of the current space under « Move to a Space »', async () => {
    render()

    const row = await screen.findByTestId('edit-room-move')

    expect(within(row).getByText('Beta')).toBeTruthy()
  })

  it('shows no space name on that row for a room in no space', async () => {
    render({ room: aRoom({ id: ROOM, name: 'Dev' }) })

    const row = await screen.findByTestId('edit-room-move')

    expect(row.textContent).toBe('Move to a Space')
  })

  // Waits for the open transition and the FocusTrap of MUI's Modal to run.
  const settle = (): Promise<void> =>
    act(async () => {
      await new Promise(resolve => setTimeout(resolve, 600))
    })

  it('opens with the focus on the current row, once the dialog has settled', async () => {
    render()
    const dialog = await open()

    await settle()

    expect(document.activeElement).toBe(
      within(dialog).getByRole('treeitem', { name: 'Beta' })
    )
  })

  it('opens with the focus on « No space » when the room has no space, once the dialog has settled', async () => {
    render({ room: aRoom({ id: ROOM, name: 'Dev' }) })
    const dialog = await open()

    await settle()

    expect(document.activeElement).toBe(
      within(dialog).getByRole('treeitem', { name: 'No space' })
    )
  })

  it('keeps the focus on the current row when the dialog is drawn again', async () => {
    render()
    const dialog = await open()
    await settle()

    // the room list refreshes behind the dialog (a move elsewhere, a sync)
    await act(async () => {
      await Promise.resolve()
    })

    expect(document.activeElement).toBe(
      within(dialog).getByRole('treeitem', { name: 'Beta' })
    )
    expect(document.activeElement?.getAttribute('role')).not.toBe('dialog')
  })

  it('gives the focus back to « Move to a Space » when Escape closes it', async () => {
    render()
    // a real click focuses the button first; fireEvent.click does not
    ;(await screen.findByTestId('edit-room-move')).focus()
    await open()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('edit-room-move'))
    })
  })

  it('offers the spaces whose rights are known while another space has not answered yet', async () => {
    render({ pending: ['!d'] })
    const dialog = await open()

    expect(within(dialog).getByRole('treeitem', { name: 'Alpha' })).toBeTruthy()
    expect(within(dialog).getByRole('treeitem', { name: 'Beta' })).toBeTruthy()
    expect(within(dialog).queryByRole('treeitem', { name: 'Delta' })).toBeNull()
  })

  it('offers nothing while the rights of the room have not come back', async () => {
    render({ pending: [ROOM] })

    await screen.findByTestId('edit-room')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Move to a Space' })
      ).toBeNull()
    })
  })

  it('offers nothing while the room is not in the room list yet', async () => {
    render({ isListed: false })

    await screen.findByTestId('edit-room')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Move to a Space' })
      ).toBeNull()
    })
  })

  it('shows « No space » as a plain row: no logo and no initials', async () => {
    render()
    const dialog = await open()
    const row = within(dialog).getByRole('treeitem', { name: 'No space' })

    expect(row.querySelector('img')).toBeNull()
    expect(row.textContent).toBe('No space')
  })
})

describe('RoomEditPanel: Move to a Space under StrictMode (the dev app)', () => {
  it.each([
    ['the current parent', ['!b'], 'Beta'],
    ['No space, for a room with no parent', [], 'No space']
  ])(
    'opens with the focus on %s, not on the dialog',
    async (_, parents, name) => {
      render({
        strict: true,
        room: aRoom({ id: ROOM, name: 'Dev', parentSpaceIds: parents })
      })
      const opener = await screen.findByRole('button', {
        name: 'Move to a Space'
      })
      opener.focus()
      fireEvent.click(opener)
      const dialog = await screen.findByRole('dialog', {
        name: 'Move to a Space'
      })
      await new Promise(resolve => setTimeout(resolve, 300))

      await waitFor(() => {
        expect(document.activeElement).toBe(
          within(dialog).getByRole('treeitem', { name })
        )
      })
      expect(document.activeElement).not.toBe(dialog)
    }
  )
})
