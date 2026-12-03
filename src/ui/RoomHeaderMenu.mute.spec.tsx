/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type NotificationLevel } from '@/domain/notifications'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomHeaderMenu } from './RoomHeaderMenu'

// Issue #1546: a room read under the « Unread » filter leaves the list, and
// its row menu, the place of Mute (D247), with it. The « … » of the header of
// the open room offers it: muted is level `none`; Mute sets `none`, Unmute
// sets `all`; a room on `mentions` offers Mute.

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
jest.mock('./JumpToDate', () => ({ JumpToDate: () => null }))
const mockRooms = {
  setNotificationLevel: jest.fn(),
  reportRoom: jest.fn(),
  deleteChat: jest.fn(),
  leaveRoom: jest.fn()
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      rooms: mockRooms,
      members: { ignorePerson: jest.fn() },
      tracking: { trackUiAction: () => undefined }
    },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))

const ROOM = '!room:localhost'

function renderMenu(
  notificationLevel: NotificationLevel,
  isDirect = false
): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      {withToasts(
        <RoomHeaderMenu
          roomId={ROOM}
          isDirect={isDirect}
          peerId={isDirect ? '@peer:localhost' : null}
          name="Team"
          notificationLevel={notificationLevel}
          onOpenInfo={() => undefined}
          onOpenProfile={() => undefined}
        />
      )}
    </QueryClientProvider>
  )
}

const openMenu = (): void => {
  fireEvent.click(screen.getByTestId('header-more'))
}

describe('Mute from the « … » of the header (#1546)', () => {
  beforeEach(() => {
    mockRooms.setNotificationLevel.mockReset()
    mockRooms.setNotificationLevel.mockResolvedValue({ ok: true })
  })

  it.each([
    ['a group', false],
    ['a direct message', true]
  ])('%s that is not muted offers « Mute »', async (_name, isDirect) => {
    renderMenu('all', isDirect)
    openMenu()
    const item = await screen.findByTestId('menu-toggle-mute')
    expect(within(item).getByText('rooms.bulkMute')).toBeTruthy()
  })

  it.each([
    ['a group', false],
    ['a direct message', true]
  ])('%s that is muted offers « Unmute »', async (_name, isDirect) => {
    renderMenu('none', isDirect)
    openMenu()
    const item = await screen.findByTestId('menu-toggle-mute')
    expect(within(item).getByText('rooms.unmute')).toBeTruthy()
  })

  it('a room on mentions only offers « Mute »', async () => {
    renderMenu('mentions')
    openMenu()
    const item = await screen.findByTestId('menu-toggle-mute')
    expect(within(item).getByText('rooms.bulkMute')).toBeTruthy()
  })

  it('Mute sets the level to none, and closes the menu', async () => {
    renderMenu('all')
    openMenu()
    fireEvent.click(await screen.findByTestId('menu-toggle-mute'))
    await waitFor(() => {
      expect(mockRooms.setNotificationLevel).toHaveBeenCalledWith(
        ROOM,
        'none',
        'pointer'
      )
    })
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
  })

  it('Unmute sets the level to all', async () => {
    renderMenu('none')
    openMenu()
    fireEvent.click(await screen.findByTestId('menu-toggle-mute'))
    await waitFor(() => {
      expect(mockRooms.setNotificationLevel).toHaveBeenCalledWith(
        ROOM,
        'all',
        'pointer'
      )
    })
  })

  it('after Mute, the menu offers « Unmute » at once, before the sync brings the push rules back', async () => {
    // The level given stays « all »: the view has not read the new rules yet
    renderMenu('all')
    openMenu()
    fireEvent.click(await screen.findByTestId('menu-toggle-mute'))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    openMenu()
    const item = await screen.findByTestId('menu-toggle-mute')
    expect(within(item).getByText('rooms.unmute')).toBeTruthy()
  })

  it('a refusal shows the error toast, and the item goes back to « Mute »', async () => {
    mockRooms.setNotificationLevel.mockResolvedValue({
      ok: false,
      error: 'forbidden'
    })
    renderMenu('all')
    openMenu()
    fireEvent.click(await screen.findByTestId('menu-toggle-mute'))
    expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
    openMenu()
    const item = await screen.findByTestId('menu-toggle-mute')
    expect(within(item).getByText('rooms.bulkMute')).toBeTruthy()
  })

  it('the other items of a group stay', async () => {
    renderMenu('all')
    openMenu()
    await screen.findByTestId('menu-toggle-mute')
    for (const id of [
      'menu-report',
      'menu-room-info',
      'menu-delete-chat',
      'menu-leave'
    ])
      expect(screen.getByTestId(id)).toBeTruthy()
  })

  it('the other items of a direct message stay', async () => {
    renderMenu('all', true)
    openMenu()
    await screen.findByTestId('menu-toggle-mute')
    for (const id of ['menu-view-contact', 'menu-report', 'menu-block'])
      expect(screen.getByTestId(id)).toBeTruthy()
  })
})
