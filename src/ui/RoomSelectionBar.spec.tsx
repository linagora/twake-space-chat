/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { RoomSelectionBar } from './RoomSelectionBar'

jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
const mockRooms = { markRoomAsRead: jest.fn(), markSpaceAsRead: jest.fn() }
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: { rooms: mockRooms, tracking: { trackUiAction: () => undefined } },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

function List(): ReactElement | null {
  const [isSelecting, setIsSelecting] = useState(true)
  return isSelecting ? (
    <RoomSelectionBar
      roomIds={['!a:localhost', '!b:localhost']}
      spaceIds={['!b:localhost']}
      canLeave
      allMuted={false}
      onDone={() => {
        setIsSelecting(false)
      }}
      onLeft={() => undefined}
    />
  ) : null
}

async function markReadAndFail(): Promise<void> {
  mockRooms.markRoomAsRead.mockResolvedValue({ ok: false, error: 'forbidden' })
  mockRooms.markSpaceAsRead.mockResolvedValue({ ok: true })
  renderWithTheme(withToasts(<List />))
  fireEvent.click(screen.getByTestId('bulk-mark-read'))
  await wait(300)
}

describe('the toast of the selection bar', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('a bulk action that failed says so, and it stays until closed', async () => {
    await markReadAndFail()
    expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
  })

  it('the error has a Close button that closes it', async () => {
    await markReadAndFail()
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText(/^chat\.actionFailed/)).toBe(null)
  })
})

describe('Mark as read of the selection bar', () => {
  it('reads every room of a ticked space', async () => {
    jest.useFakeTimers()
    mockRooms.markRoomAsRead.mockResolvedValue({ ok: true })
    mockRooms.markSpaceAsRead.mockResolvedValue({ ok: true })
    renderWithTheme(withToasts(<List />))
    fireEvent.click(screen.getByTestId('bulk-mark-read'))
    await wait(300)
    expect(mockRooms.markRoomAsRead).toHaveBeenCalledWith(
      '!a:localhost',
      'pointer'
    )
    expect(mockRooms.markSpaceAsRead).toHaveBeenCalledWith(
      '!b:localhost',
      'pointer'
    )
    jest.useRealTimers()
  })
})
