/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EmbedCall } from './EmbedCall'

// The call over the page of Twake Space (D110) outside a room of the frame:
// its native view, or the slot of the frame of Meet when the call is drawn
// there (D657); never both.

let mockFrame: FrameState = 'none'
let mockCallRoom: string | null = 'r'
jest.mock('./useCall', () => ({
  useCallRoomId: () => mockCallRoom,
  useIsInCall: (roomId: string) => mockCallRoom === roomId,
  useFullPage: () => undefined,
  useFrameState: () => mockFrame,
  useFrameRoomId: () => (mockFrame === 'none' ? null : mockCallRoom)
}))
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/embed/new' })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: { calls: { callControls: { leave: () => Promise.resolve() } } }
  })
}))
jest.mock('./IncomingCallBanner', () => ({ IncomingCallBanner: () => null }))
jest.mock('./CallDeclinedNotice', () => ({ CallDeclinedNotice: () => null }))
jest.mock('../lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))

beforeEach(() => {
  mockFrame = 'none'
  mockCallRoom = 'r'
})

describe('the call over the frame of Twake Space', () => {
  it('shows the native view of the call when the call is not in a frame', () => {
    renderWithTheme(<EmbedCall />)

    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
  })

  it.each(['opening', 'in'] as const)(
    'shows the slot of the frame, not the native view, while the frame is %s',
    state => {
      mockFrame = state

      renderWithTheme(<EmbedCall />)

      expect(
        screen
          .getByTestId('embed-call')
          .querySelector('[data-testid="call-frame-slot"]')
      ).not.toBeNull()
      expect(screen.queryByTestId('call-view')).toBeNull()
    }
  )

  it('shows nothing without a call', () => {
    mockCallRoom = null

    renderWithTheme(<EmbedCall />)

    expect(screen.queryByTestId('embed-call')).toBeNull()
  })

  it('names the layer of the room on its slot: the cover of the page is below it', () => {
    mockFrame = 'in'

    renderWithTheme(<EmbedCall />)

    expect(
      screen.getByTestId('call-frame-slot').getAttribute('data-layer')
    ).toBe('room')
  })

  it('in the frame of Space, the bar offers Leave and no Detach: Space has no window to send the call to', () => {
    mockFrame = 'in'

    renderWithTheme(<EmbedCall />)

    expect(screen.getByRole('button', { name: 'call.leave' })).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'call.detach' })).toBeNull()
  })
})
