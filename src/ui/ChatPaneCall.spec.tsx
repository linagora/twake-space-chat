/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatPaneCall } from './ChatPaneCall'

// The call in the room: the native view of the call, or, while the call is
// drawn by the page of Meet in a frame (D657), the empty slot over which the
// frame lies. Never both: two calls would join twice.

let mockFrame: FrameState = 'none'
jest.mock('./calls/useCall', () => ({
  useCallRoomId: () => 'r',
  useIsInCall: () => true,
  useFrameState: () => mockFrame,
  useFrameRoomId: () => (mockFrame === 'none' ? null : 'r')
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      calls: { callControls: { leave: () => Promise.resolve() } }
    }
  })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('./lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))

beforeEach(() => {
  mockFrame = 'none'
})

describe('the call of the room', () => {
  it('is the native view of the call when the call is not in a frame', () => {
    renderWithTheme(<ChatPaneCall roomId="r" isInCall isEmbedded={false} />)

    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
  })

  it.each(['opening', 'in'] as const)(
    'is the slot of the frame, not the native view, while the frame is %s',
    state => {
      mockFrame = state

      renderWithTheme(<ChatPaneCall roomId="r" isInCall isEmbedded={false} />)

      expect(screen.getByTestId('call-frame-slot')).not.toBeNull()
      expect(screen.queryByTestId('call-view')).toBeNull()
    }
  )

  it('is the slot inside Twake Space too, when a frame is there', () => {
    mockFrame = 'in'

    renderWithTheme(<ChatPaneCall roomId="r" isInCall isEmbedded />)

    expect(screen.getByTestId('call-frame-slot')).not.toBeNull()
    expect(screen.queryByTestId('call-view')).toBeNull()
  })

  it('is nothing for a room without a call, frame or not', () => {
    mockFrame = 'in'

    renderWithTheme(
      <ChatPaneCall roomId="r" isInCall={false} isEmbedded={false} />
    )

    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
    expect(screen.queryByTestId('call-view')).toBeNull()
  })

  it('names the layer of the room on its slot, under the windows of the threads', () => {
    mockFrame = 'in'

    renderWithTheme(<ChatPaneCall roomId="r" isInCall isEmbedded={false} />)

    expect(
      screen.getByTestId('call-frame-slot').getAttribute('data-layer')
    ).toBe('room')
  })
})
