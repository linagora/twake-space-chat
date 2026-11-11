/** @jest-environment jsdom */
import { act, fireEvent, screen, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { type FrameState } from '@/application/useCases/callFrameJoin'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CallFrameHost } from './CallFrameHost'
import { CallSurface } from './CallSurface'
import { FrameCallBar } from './FrameCallBar'

// While the call is drawn by the page of Meet in a frame (D657), Chat draws
// the way out itself, beside the frame: the buttons of Meet can be out of
// sight in a small window, and the room had none at all. The same names and
// test ids as the native call (`leave-call`, `call-detach`).

jest.mock('@/app/twakeSpace', () => ({ claimPage: () => undefined }))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../lazyPanels', () => ({
  CallView: ({ roomId }: { roomId: string }) => (
    <div data-testid="call-view">{roomId}</div>
  )
}))

const control: {
  state: FrameState
  listeners: Set<() => void>
} = { state: 'none', listeners: new Set() }
const frame = new FakeCallFrame()
const mockLeave = jest.fn(() => Promise.resolve())
const mockNoControls = { value: false }
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      callFrame: frame,
      calls: {
        callControls: mockNoControls.value
          ? null
          : {
              leave: mockLeave,
              subscribe: (listener: () => void) => {
                control.listeners.add(listener)
                return () => control.listeners.delete(listener)
              },
              subscribeMembers: () => () => undefined,
              frameState: () => control.state,
              frameRoomId: () => (control.state === 'none' ? null : 'r'),
              currentRoomId: () => (control.state === 'in' ? 'r' : null)
            }
      }
    }
  })
}))

function setFrame(state: FrameState): void {
  act(() => {
    control.state = state
    control.listeners.forEach(listener => {
      listener()
    })
  })
}

function renderSurface(
  props: {
    layer?: 'room' | 'window'
    onDetach?: () => void
  } = {}
): void {
  function Page(): ReactElement {
    return (
      <>
        <CallFrameHost />
        <main data-testid="page">
          <CallSurface
            roomId="r"
            fills="always"
            layer={props.layer ?? 'room'}
            onDetach={props.onDetach}
          />
        </main>
      </>
    )
  }
  renderWithTheme(<Page />)
}

beforeEach(() => {
  control.state = 'none'
  control.listeners.clear()
  mockLeave.mockClear()
  mockNoControls.value = false
  frame.container = null
})

describe('the way out of a call in a frame of Meet, drawn by Chat', () => {
  it.each<FrameState>(['opening', 'in'])(
    'in the room, offers Leave and Detach while the frame is %s',
    state => {
      renderSurface({ onDetach: () => undefined })
      setFrame(state)

      expect(screen.getByRole('button', { name: 'call.leave' })).not.toBeNull()
      expect(screen.getByRole('button', { name: 'call.detach' })).not.toBeNull()
    }
  )

  it('Leave ends the call as the native one does', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('in')

    fireEvent.click(screen.getByTestId('leave-call'))

    expect(mockLeave).toHaveBeenCalledTimes(1)
    expect(mockLeave).toHaveBeenCalledWith('pointer')
  })

  it('Detach hands the call to the window, as the native one does, and does not leave', () => {
    const onDetach = jest.fn()
    renderSurface({ onDetach })
    setFrame('in')

    fireEvent.click(screen.getByTestId('call-detach'))

    expect(onDetach).toHaveBeenCalledTimes(1)
    expect(mockLeave).not.toHaveBeenCalled()
  })

  it('offers no Detach where the screen gives none (Twake Space, the window)', () => {
    renderSurface({ onDetach: undefined })
    setFrame('in')

    expect(screen.queryByTestId('call-detach')).toBeNull()
    expect(screen.getByTestId('leave-call')).not.toBeNull()
  })

  it('in the window, offers Leave', () => {
    renderSurface({ layer: 'window' })
    setFrame('in')

    fireEvent.click(screen.getByRole('button', { name: 'call.leave' }))

    expect(mockLeave).toHaveBeenCalledWith('pointer')
  })

  it('its buttons are real buttons, in the tab order', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('in')

    for (const name of ['call.leave', 'call.detach']) {
      const button = screen.getByRole('button', { name })
      expect(button.tagName).toBe('BUTTON')
      expect(button.tabIndex).toBeGreaterThanOrEqual(0)
      expect((button as HTMLButtonElement).disabled).toBe(false)
    }
  })

  it('changes nothing for the native call: its view, and no bar of Chat', () => {
    renderSurface({ onDetach: () => undefined })

    expect(screen.getByTestId('call-view').textContent).toBe('r')
    expect(screen.queryByTestId('leave-call')).toBeNull()
    expect(screen.queryByTestId('call-detach')).toBeNull()
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
  })

  it('goes away with the call: the bar and the slot leave together', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('in')

    setFrame('none')

    expect(screen.queryByTestId('leave-call')).toBeNull()
    expect(screen.queryByTestId('call-frame-slot')).toBeNull()
  })
})

// The bar is drawn by Chat, outside the frame: the host lies over the slot
// alone, so the bar is never covered; and the host never changes parent, so
// the bar showing does not reload the page of Meet (D661).
describe('where the bar stands', () => {
  it('is not inside the host nor the slot, which stay empty of it', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('in')

    const bar = screen.getByTestId('leave-call')

    expect(screen.getByTestId('call-frame-host').contains(bar)).toBe(false)
    expect(screen.getByTestId('call-frame-slot').contains(bar)).toBe(false)
  })

  it('is beside the slot, before it, and not over it', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('in')

    const slot = screen.getByTestId('call-frame-slot')
    const bar = screen.getByTestId('leave-call')
    const row = slot.parentElement

    expect(row?.contains(bar)).toBe(true)
    expect(
      bar.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('keeps the very same host, handed over once, when the bar shows and when the user gets in', () => {
    const attach = jest.spyOn(frame, 'attach')
    renderSurface({ onDetach: () => undefined })
    setFrame('opening')
    const host = screen.getByTestId('call-frame-host')
    const parent = host.parentElement
    const drawn = document.createElement('iframe')
    host.appendChild(drawn)

    setFrame('in')

    expect(screen.getByTestId('call-frame-host')).toBe(host)
    expect(host.parentElement).toBe(parent)
    expect(host.contains(drawn)).toBe(true)
    expect(attach).toHaveBeenCalledTimes(1)
    expect(
      within(screen.getByTestId('page')).getByTestId('leave-call')
    ).not.toBeNull()
  })

  it('keeps the same slot element when the user gets in', () => {
    renderSurface({ onDetach: () => undefined })
    setFrame('opening')
    const slot = screen.getByTestId('call-frame-slot')

    setFrame('in')

    expect(screen.getByTestId('call-frame-slot')).toBe(slot)
  })
})

// The type of `callControls` allows null anywhere in the app: Leave then
// does nothing, without an error.
describe('the bar without call controls', () => {
  it('Leave does not throw and ends no call', () => {
    mockNoControls.value = true
    renderWithTheme(<FrameCallBar />)

    expect(() => {
      fireEvent.click(screen.getByTestId('leave-call'))
    }).not.toThrow()
    expect(mockLeave).not.toHaveBeenCalled()
  })
})
