/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomHeaderMenu } from './RoomHeaderMenu'

// The toasts of the « … » of the header (D374, D488, D636): one duration for
// a plain message, an error stays until closed and can be closed.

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
  reportRoom: jest.fn(),
  deleteChat: jest.fn(),
  leaveRoom: jest.fn(),
  undeleteChat: jest.fn()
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

function renderMenu(): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      {withToasts(
        <RoomHeaderMenu
          roomId="!room:localhost"
          isDirect={false}
          peerId={null}
          name="Team"
          notificationLevel="all"
          onOpenInfo={() => undefined}
          onOpenProfile={() => undefined}
        />
      )}
    </QueryClientProvider>
  )
}

// The time goes by, then what it closed leaves the screen
async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

/** Picks an item of the « … », confirms it, and lets its dialog close. */
async function choose(item: string): Promise<void> {
  fireEvent.click(screen.getByTestId('header-more'))
  fireEvent.click(screen.getByTestId(item))
  fireEvent.click(screen.getByTestId('confirm'))
  await wait(300)
}

describe('the toasts of the header menu', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockRooms.reportRoom.mockResolvedValue({ ok: true })
    mockRooms.deleteChat.mockResolvedValue({ ok: true })
    mockRooms.leaveRoom.mockResolvedValue({ ok: true })
    mockRooms.undeleteChat.mockResolvedValue({ ok: true })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('a reported room says so', async () => {
    renderMenu()
    await choose('menu-report')
    expect(await screen.findByText('info.reported')).toBeTruthy()
  })

  it('the message of a reported room goes after the one duration of a toast without action', async () => {
    renderMenu()
    await choose('menu-report')
    await screen.findByText('info.reported')
    await wait(3500)
    expect(screen.queryByText('info.reported')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('info.reported')).toBe(null)
  })

  it('a report the server refuses says the action failed, and stays until closed', async () => {
    mockRooms.reportRoom.mockResolvedValue({ ok: false, error: 'forbidden' })
    renderMenu()
    await choose('menu-report')
    expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
    await wait(60_000)
    expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
  })

  it('the error of a refused report has a Close button that closes it', async () => {
    mockRooms.reportRoom.mockResolvedValue({ ok: false, error: 'forbidden' })
    renderMenu()
    await choose('menu-report')
    await screen.findByText(/^chat\.actionFailed/)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(1000)
    expect(screen.queryByText(/^chat\.actionFailed/)).toBe(null)
  })

  it('a deleted chat says « Chat deleted » with Undo, and stays until closed', async () => {
    renderMenu()
    await choose('menu-delete-chat')
    expect(await screen.findByText('header.deleted')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'header.undoDelete' })
    ).toBeTruthy()
    await wait(60_000)
    expect(screen.queryByText('header.deleted')).not.toBe(null)
  })

  it('Undo of « Chat deleted » brings the chat back and closes the toast', async () => {
    renderMenu()
    await choose('menu-delete-chat')
    await screen.findByText('header.deleted')
    fireEvent.click(screen.getByRole('button', { name: 'header.undoDelete' }))
    await wait(1000)
    expect(mockRooms.undeleteChat).toHaveBeenCalledWith(
      '!room:localhost',
      'pointer'
    )
    expect(screen.queryByText('header.deleted')).toBe(null)
  })

  it('a chat that could not be deleted says the action failed', async () => {
    mockRooms.deleteChat.mockResolvedValue({ ok: false, error: 'forbidden' })
    renderMenu()
    await choose('menu-delete-chat')
    expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
  })

  it('a room that could not be left says the action failed', async () => {
    mockRooms.leaveRoom.mockResolvedValue({ ok: false, error: 'forbidden' })
    renderMenu()
    await choose('menu-leave')
    expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
  })

  it('two toasts never show together: the second waits until the first is closed', async () => {
    renderMenu()
    await choose('menu-delete-chat')
    expect(await screen.findByText('header.deleted')).toBeTruthy()

    await choose('menu-report')
    // One toast at a time, in the order they came
    expect(screen.queryByText('header.deleted')).not.toBe(null)
    expect(screen.queryByText('info.reported')).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText('header.deleted')).toBe(null)
    expect(screen.queryByText('info.reported')).not.toBe(null)
  })
})
