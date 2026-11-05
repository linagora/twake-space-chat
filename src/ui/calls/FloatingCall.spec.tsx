/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { notePlacement, useIsCallInRoom } from './callPlacement'
import { FloatingCall } from './FloatingCall'

// jsdom has no PointerEvent, and drops the coordinates of its fallback
class TestPointerEvent extends MouseEvent {
  pointerId = 1
}
Object.assign(window, { PointerEvent: TestPointerEvent })
Element.prototype.setPointerCapture = (): void => undefined

// react-router 8 is ES modules only: the room on screen stands in for it
let mockShownRoom: string | null = 'r'
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useMatch: () =>
    mockShownRoom === null ? null : { params: { roomId: mockShownRoom } },
  useNavigate: () => mockNavigate
}))
let mockCallRoom: string | null = 'r'
jest.mock('./useCall', () => ({
  useCallRoomId: () => mockCallRoom,
  useIsInCall: (roomId: string) => mockCallRoom === roomId
}))
const mockTrack = jest.fn()
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      tracking: { trackUiAction: mockTrack },
      rooms: {
        fetchRoomList: () =>
          Promise.resolve([
            { room: { id: 'r', name: 'General', alias: '#general:hs' } }
          ])
      }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))
let mockNarrow = false
jest.mock('@linagora/twake-mui', () => ({
  ...jest.requireActual<object>('@linagora/twake-mui'),
  useMediaQuery: () => mockNarrow
}))

function PaneProbe(): React.ReactElement {
  return <output data-testid="in-room">{String(useIsCallInRoom('r'))}</output>
}

const client = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderFrame(): { showRoom: (room: string | null) => void } {
  const queries = client()
  const tree = (): React.ReactElement => (
    <QueryClientProvider client={queries}>
      <FloatingCall />
      <PaneProbe />
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  return {
    showRoom: room => {
      mockShownRoom = room
      rerender(tree())
    }
  }
}

beforeEach(() => {
  localStorage.clear()
  mockShownRoom = 'r'
  mockCallRoom = 'r'
  mockNarrow = false
  mockNavigate.mockClear()
  mockTrack.mockClear()
  act(() => {
    notePlacement({ shownRoomId: null, callRoomId: null })
  })
})

describe('the call that left its room', () => {
  it('shows no window while the user stays in the room of the call', () => {
    renderFrame()
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
  })

  it('floats when the user opens another room', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.getByTestId('in-room').textContent).toBe('false')
  })

  it('floats over a page without a room', () => {
    const { showRoom } = renderFrame()
    showRoom(null)
    expect(screen.getByTestId('call-window')).not.toBeNull()
  })

  it('keeps floating when the user comes back, the room free', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    showRoom('r')
    expect(screen.getByTestId('call-window')).not.toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('false')
  })

  it('goes back to the call of its room from the menu, not to a large window', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    fireEvent.click(screen.getByTestId('call-window-expand'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
    showRoom('r')
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'call_window_changed',
        change: 'expanded'
      })
    )
  })

  it('counts a link by the address of the room as its room', async () => {
    const { showRoom } = renderFrame()
    await act(() => Promise.resolve())
    showRoom('#general:hs')
    await act(() => Promise.resolve())
    expect(screen.queryByTestId('call-window')).toBeNull()
    expect(screen.getByTestId('in-room').textContent).toBe('true')
  })

  it('keeps the place where the pointer let go', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    const bar = screen.getByTestId('call-window-bar')
    const start = screen.getByTestId('call-window').style.left
    fireEvent.pointerDown(bar, { button: 0, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(bar, { clientX: 150, clientY: 200 })
    fireEvent.pointerUp(bar)
    expect(
      JSON.parse(localStorage.getItem('twake-chat:call-window') ?? '{}')
    ).toMatchObject({ x: parseInt(start, 10) - 50 })
  })

  it('tells the band without interrupting at each screen', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.getByTestId('call-band').getAttribute('role')).toBe('status')
  })

  it('shows nothing without a call', () => {
    mockCallRoom = null
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.queryByTestId('call-window')).toBeNull()
  })

  it('remembers where the menu put it', () => {
    const { showRoom } = renderFrame()
    showRoom('s')
    fireEvent.click(screen.getByTestId('call-window-menu'))
    fireEvent.click(screen.getByTestId('call-window-top-left'))
    expect(screen.getByTestId('call-window').style.left).toBe('0px')
    expect(screen.getByTestId('call-window').style.top).toBe('0px')
    expect(
      JSON.parse(localStorage.getItem('twake-chat:call-window') ?? '{}')
    ).toMatchObject({ x: 0, y: 0 })
  })

  it('starts where it was last left', () => {
    localStorage.setItem(
      'twake-chat:call-window',
      JSON.stringify({ x: 12, y: 34, width: 400, height: 300 })
    )
    const { showRoom } = renderFrame()
    showRoom('s')
    const { style } = screen.getByTestId('call-window')
    expect([style.left, style.top, style.width, style.height]).toEqual([
      '12px',
      '34px',
      '400px',
      '300px'
    ])
  })

  it('is a band on a phone, a press away from the call', () => {
    mockNarrow = true
    const { showRoom } = renderFrame()
    showRoom('s')
    expect(screen.queryByTestId('call-window')).toBeNull()
    fireEvent.click(screen.getByTestId('call-band-expand'))
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/r')
  })
})
