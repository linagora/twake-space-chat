/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomRowMenu } from './RoomRowMenu'

let mockIsTeamsTab = false
jest.mock('@/app/teamsTab', () => ({
  isTeamsTab: () => mockIsTeamsTab,
  finishBeforeTeamsCloses: () => Promise.resolve()
}))
jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
const mockRooms = {
  leaveRoom: jest.fn(),
  deleteChat: jest.fn(),
  markRoomAsRead: jest.fn(),
  markSpaceAsRead: jest.fn(),
  markRoomAsUnread: jest.fn(),
  undeleteChat: jest.fn()
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: { rooms: mockRooms, tracking: { trackUiAction: () => undefined } },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))

const entryOf = (isDirect: boolean): RoomListEntry => ({
  room: aRoom({
    id: '!row:localhost',
    name: 'Team',
    kind: isDirect ? 'direct' : 'discussion'
  }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

function renderRow(isDirect = false): void {
  renderWithTheme(
    withToasts(
      <ul>
        <li>
          <RoomRowMenu
            entry={entryOf(isDirect)}
            onSelect={() => undefined}
            onLeft={() => undefined}
          />
        </li>
      </ul>
    )
  )
}

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

async function leaveOrDelete(item: string): Promise<void> {
  fireEvent.click(screen.getByTestId('room-row-menu'))
  fireEvent.click(screen.getByTestId(item))
  fireEvent.click(screen.getByTestId('confirm'))
  await wait(300)
}

describe('the toasts of the « … » of a row', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockRooms.leaveRoom.mockResolvedValue({ ok: false, error: 'forbidden' })
    mockRooms.deleteChat.mockResolvedValue({ ok: true })
    mockRooms.undeleteChat.mockResolvedValue({ ok: true })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('a room that could not be left says the action failed, and it stays until closed', async () => {
    renderRow()
    await leaveOrDelete('row-leave-room')
    expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
  })

  it('the error has a Close button that closes it', async () => {
    renderRow()
    await leaveOrDelete('row-leave-room')
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText(/^chat\.actionFailed/)).toBe(null)
  })

  it('a deleted direct chat says « Chat deleted » with Undo, which brings it back', async () => {
    renderRow(true)
    await leaveOrDelete('row-delete-chat')
    expect(screen.queryByText('header.deleted')).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'header.undoDelete' }))
    await wait(300)
    expect(mockRooms.undeleteChat).toHaveBeenCalledWith(
      '!row:localhost',
      'pointer'
    )
    expect(screen.queryByText('header.deleted')).toBe(null)
  })

  it('in a tab of Teams, leaves the room only once the time to undo has passed', async () => {
    mockIsTeamsTab = true
    mockRooms.leaveRoom.mockResolvedValue({ ok: true })
    renderRow()
    await leaveOrDelete('row-leave-room')
    expect(screen.queryByText('undo.leave {"name":"Team"}')).not.toBe(null)
    fireEvent.click(screen.getByTestId('undo'))
    await wait(60_000)
    expect(mockRooms.leaveRoom).not.toHaveBeenCalled()

    await leaveOrDelete('row-leave-room')
    await wait(60_000)
    expect(mockRooms.leaveRoom).toHaveBeenCalledWith(
      '!row:localhost',
      'pointer',
      { isPageClosing: false }
    )
    mockIsTeamsTab = false
  })
})

describe('« Mark as read » of a row', () => {
  it('on a space, reads every room of the space', () => {
    mockRooms.markSpaceAsRead.mockResolvedValue({ ok: true })
    renderWithTheme(
      <ul>
        <li>
          <RoomRowMenu
            entry={{
              ...entryOf(false),
              room: aRoom({ id: '!space:localhost', isSpace: true }),
              unread: { unreadCount: 4, mentionCount: 0 }
            }}
            onSelect={() => undefined}
            onLeft={() => undefined}
          />
        </li>
      </ul>
    )
    fireEvent.click(screen.getByTestId('room-row-menu'))
    fireEvent.click(screen.getByTestId('mark-read'))
    expect(mockRooms.markSpaceAsRead).toHaveBeenCalledWith(
      '!space:localhost',
      'pointer'
    )
    expect(mockRooms.markRoomAsRead).not.toHaveBeenCalled()
  })
})

describe('the « … » of a row at rest', () => {
  const button = (): HTMLElement => screen.getByTestId('room-row-menu')
  const isBare = (): boolean =>
    !button().classList.contains('MuiIconButton-root')

  it('is a bare button with its name, and no menu is built', () => {
    renderRow()

    expect(isBare()).toBe(true)
    expect(button().getAttribute('aria-label')).toBe(
      'rooms.options {"name":"Team"}'
    )
    expect(button().getAttribute('aria-haspopup')).toBe('menu')
    expect(document.querySelector('[role="menu"]')).toBe(null)
  })

  it('is dressed as soon as the pointer is on the row', () => {
    renderRow()

    fireEvent.pointerEnter(screen.getByRole('listitem'))

    expect(isBare()).toBe(false)
  })

  it('keeps the focus of the keyboard when it is dressed', () => {
    renderRow()

    act(() => {
      button().focus()
    })

    expect(isBare()).toBe(false)
    expect(document.activeElement).toBe(button())
  })

  it('opens its menu at the first press, even with nothing before it', () => {
    renderRow()

    fireEvent.click(button())

    expect(screen.queryByRole('menu')).not.toBe(null)
    expect(button().getAttribute('aria-expanded')).toBe('true')
  })

  it('opens its menu on a right click of the row', () => {
    renderRow()

    fireEvent.contextMenu(screen.getByRole('listitem'))

    expect(screen.queryByRole('menu')).not.toBe(null)
  })
})
