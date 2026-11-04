/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallWindow } from './CallWindow'

// jsdom has no PointerEvent, and drops the coordinates of its fallback
class TestPointerEvent extends MouseEvent {
  pointerId = 1
}
Object.assign(window, { PointerEvent: TestPointerEvent })
// Nor pointer capture
Element.prototype.setPointerCapture = (): void => undefined

const rect = { x: 100, y: 100, width: 420, height: 340 }

function renderWindow(): {
  onDrag: jest.Mock
  onDone: jest.Mock
  onExpand: jest.Mock
} {
  const onDrag = jest.fn()
  const onDone = jest.fn()
  const onExpand = jest.fn()
  renderWithTheme(
    <CallWindow
      title="General"
      menuLabel="Move and resize"
      menuIcon={<span />}
      actions={[
        {
          id: 'expand',
          label: 'Full screen',
          icon: <span />,
          onClick: onExpand
        }
      ]}
      rect={rect}
      onDrag={onDrag}
      onDone={onDone}
    >
      <p>the call</p>
    </CallWindow>
  )
  return { onDrag, onDone, onExpand }
}

function drag(element: HTMLElement, dx: number, dy: number): void {
  fireEvent.pointerDown(element, { button: 0, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(element, { clientX: 200 + dx, clientY: 200 + dy })
  fireEvent.pointerUp(element)
}

describe('the call window', () => {
  it('moves with its bar', () => {
    const { onDrag, onDone } = renderWindow()
    drag(screen.getByTestId('call-window-bar'), 30, -20)
    expect(onDrag).toHaveBeenLastCalledWith({
      from: rect,
      edge: null,
      dx: 30,
      dy: -20
    })
    expect(onDone).toHaveBeenCalledWith('moved')
  })

  it('resizes by an edge', () => {
    const { onDrag, onDone } = renderWindow()
    drag(screen.getByTestId('call-window-edge-nw'), -30, -20)
    expect(onDrag).toHaveBeenLastCalledWith({
      from: rect,
      edge: 'nw',
      dx: -30,
      dy: -20
    })
    expect(onDone).toHaveBeenCalledWith('resized')
  })

  it('says nothing of a press that moves nothing', () => {
    const { onDone } = renderWindow()
    const bar = screen.getByTestId('call-window-bar')
    fireEvent.pointerDown(bar, { button: 0, clientX: 1, clientY: 1 })
    fireEvent.pointerUp(bar)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('has one button, which opens its menu and does not drag', () => {
    const { onDrag, onExpand } = renderWindow()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    const button = screen.getByRole('button', { name: 'Move and resize' })
    fireEvent.pointerDown(button, { button: 0, clientX: 1, clientY: 1 })
    fireEvent.pointerMove(button, { clientX: 50, clientY: 50 })
    expect(onDrag).not.toHaveBeenCalled()
    fireEvent.pointerUp(button)
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Full screen' }))
    expect(onExpand).toHaveBeenCalled()
  })
})
