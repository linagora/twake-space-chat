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

/** Where the parent says the window goes: a move, or a pull of its top left. */
const follow = ({
  from,
  edge,
  dx,
  dy
}: {
  from: typeof rect
  edge: string | null
  dx: number
  dy: number
}): typeof rect =>
  edge === null
    ? { ...from, x: from.x + dx, y: from.y + dy }
    : {
        x: from.x + dx,
        y: from.y + dy,
        width: from.width - dx,
        height: from.height - dy
      }

/** Where the window shows: its place plus any shift of a transform. */
function shown(): typeof rect {
  const { style } = screen.getByRole('dialog', { name: 'General' })
  const px = (value: string | undefined): number =>
    value ? parseFloat(value) : 0
  const shift =
    /translate(?:3d)?\(\s*([-\d.]+)px(?:\s*,\s*([-\d.]+)px)?/.exec(
      style.transform
    ) ?? []
  return {
    x: px(style.left) + px(shift[1]),
    y: px(style.top) + px(shift[2]),
    width: px(style.width),
    height: px(style.height)
  }
}

function renderWindow(): {
  onDrag: jest.Mock
  onDone: jest.Mock
  onExpand: jest.Mock
} {
  const onDrag = jest.fn(follow)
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

/** Presses `element`, moves it by (dx, dy), then `beforeRelease`, lets go. */
function drag(
  element: HTMLElement,
  dx: number,
  dy: number,
  beforeRelease: () => void = () => undefined
): void {
  fireEvent.pointerDown(element, { button: 0, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(element, { clientX: 200 + dx, clientY: 200 + dy })
  beforeRelease()
  fireEvent.pointerUp(element)
}

describe('the call window', () => {
  it('moves with its bar, under the pointer, and hands over where it was let go', () => {
    const { onDrag, onDone } = renderWindow()
    const end = { ...rect, x: 130, y: 80 }
    drag(screen.getByTestId('call-window-bar'), 30, -20, () => {
      expect(shown()).toEqual(end)
    })
    expect(onDrag).toHaveBeenLastCalledWith({
      from: rect,
      edge: null,
      dx: 30,
      dy: -20
    })
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith('moved', end)
    // Nothing of the drag is left on the window once the pointer let go
    expect(
      screen.getByRole('dialog', { name: 'General' }).style.transform
    ).toBe('')
  })

  it('resizes by an edge, as it is pulled, and hands over its last size', () => {
    const { onDrag, onDone } = renderWindow()
    const end = { x: 70, y: 80, width: 450, height: 360 }
    drag(screen.getByTestId('call-window-edge-nw'), -30, -20, () => {
      expect(shown()).toEqual(end)
    })
    expect(onDrag).toHaveBeenLastCalledWith({
      from: rect,
      edge: 'nw',
      dx: -30,
      dy: -20
    })
    expect(onDone).toHaveBeenCalledWith('resized', end)
    expect(
      screen.getByRole('dialog', { name: 'General' }).style.transform
    ).toBe('')
  })

  it('hands over the last place when the system takes the pointer away', () => {
    const { onDone } = renderWindow()
    const bar = screen.getByTestId('call-window-bar')
    fireEvent.pointerDown(bar, { button: 0, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(bar, { clientX: 210, clientY: 205 })
    fireEvent.pointerCancel(bar)
    expect(onDone).toHaveBeenCalledWith('moved', { ...rect, x: 110, y: 105 })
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
