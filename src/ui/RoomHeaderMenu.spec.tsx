/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomHeaderMenu } from './RoomHeaderMenu'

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

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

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
    expect(screen.queryByText('header.deleted')).not.toBe(null)
    expect(screen.queryByText('info.reported')).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText('header.deleted')).toBe(null)
    expect(screen.queryByText('info.reported')).not.toBe(null)
  })
})

describe('the Summarize submenu of the header menu', () => {
  function renderWith(
    summarize?: { onPick: (period: unknown) => void } | null
  ): void {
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
            summarize={summarize}
          />
        )}
      </QueryClientProvider>
    )
  }
  const openSubmenu = (): void => {
    fireEvent.click(screen.getByTestId('header-more'))
    fireEvent.click(screen.getByTestId('menu-summarize'))
  }

  it('lists the five periods under « Summarize »', () => {
    renderWith({ onPick: jest.fn() })
    openSubmenu()
    for (const label of [
      'summary.sinceRead',
      'summary.today',
      'summary.last7',
      'summary.last30',
      'summary.custom'
    ]) {
      expect(screen.getByText(label)).toBeTruthy()
    }
  })

  it('draws « Summarize » with the assistant icon', () => {
    renderWith({ onPick: jest.fn() })
    fireEvent.click(screen.getByTestId('header-more'))

    expect(
      within(screen.getByTestId('menu-summarize')).queryByTestId(
        'assistant-icon'
      )
    ).not.toBeNull()
  })

  it('is absent where the assistant panel is not offered', () => {
    renderWith(null)
    fireEvent.click(screen.getByTestId('header-more'))
    expect(screen.queryByTestId('menu-summarize')).toBe(null)
  })

  it('is absent when the screen gives no way to summarize', () => {
    renderWith()
    fireEvent.click(screen.getByTestId('header-more'))
    expect(screen.queryByTestId('menu-summarize')).toBe(null)
  })

  it('« Last 7 days » asks the screen to open the assistant on 7 days', () => {
    const onPick = jest.fn()
    renderWith({ onPick })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.last7'))
    expect(onPick).toHaveBeenCalledWith({ kind: 'days', days: 7 })
  })

  it('« Today », « Last 30 days » and « Since my last read » ask for theirs', () => {
    const onPick = jest.fn()
    renderWith({ onPick })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.today'))
    expect(onPick).toHaveBeenLastCalledWith({ kind: 'today' })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.last30'))
    expect(onPick).toHaveBeenLastCalledWith({ kind: 'days', days: 30 })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.sinceRead'))
    expect(onPick).toHaveBeenLastCalledWith('unread')
  })

  it('« Custom range… » opens the dialog and a confirmed range is picked', () => {
    const onPick = jest.fn()
    renderWith({ onPick })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.custom'))
    expect(onPick).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('summary.from'), {
      target: { value: '2026-12-01' }
    })
    fireEvent.change(screen.getByLabelText('summary.to'), {
      target: { value: '2026-12-05' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'summary.confirm' }))
    expect(onPick).toHaveBeenCalledWith({
      kind: 'range',
      from: '2026-12-01',
      to: '2026-12-05'
    })
  })

  it('closing the custom dialog by its cross picks nothing', () => {
    const onPick = jest.fn()
    renderWith({ onPick })
    openSubmenu()
    fireEvent.click(screen.getByText('summary.custom'))
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    expect(onPick).not.toHaveBeenCalled()
  })
})

describe('the assistant entry of the header menu on a phone', () => {
  it('shows the animated icon of the assistant', () => {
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
            assistant={{
              label: 'Invite my assistant',
              onClick: () => undefined
            }}
          />
        )}
      </QueryClientProvider>
    )
    fireEvent.click(screen.getByTestId('header-more'))

    expect(
      within(screen.getByTestId('menu-invite-assistant')).getByTestId(
        'assistant-icon'
      )
    ).toBeTruthy()
  })

  it('shows the animated icon of the assistant on the panel entry', () => {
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
            assistantPanel={{
              label: 'Assistant panel',
              onClick: () => undefined
            }}
          />
        )}
      </QueryClientProvider>
    )
    fireEvent.click(screen.getByTestId('header-more'))

    expect(
      within(screen.getByTestId('menu-assistant-panel')).getByTestId(
        'assistant-icon'
      )
    ).toBeTruthy()
  })
})
