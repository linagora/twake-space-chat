/** @jest-environment jsdom */
import { watchLongPress } from './watchLongPress'

function pointer(
  element: HTMLElement,
  type: string,
  init: { x?: number; y?: number; pointerType?: string } = {}
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: init.x ?? 0,
    clientY: init.y ?? 0
  })
  Object.defineProperty(event, 'pointerType', {
    value: init.pointerType ?? 'touch'
  })
  element.dispatchEvent(event)
}

describe('watchLongPress', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  function setup(): {
    row: HTMLElement
    onLongPress: jest.Mock
    onClick: jest.Mock
  } {
    const row = document.createElement('div')
    const onLongPress = jest.fn()
    const onClick = jest.fn()
    row.addEventListener('click', onClick)
    watchLongPress(row, onLongPress)
    return { row, onLongPress, onClick }
  }

  it('fires after half a second and swallows the click that follows', () => {
    const { row, onLongPress, onClick } = setup()
    pointer(row, 'pointerdown', { x: 5, y: 7 })
    jest.advanceTimersByTime(500)
    expect(onLongPress).toHaveBeenCalledWith({ top: 7, left: 5 })
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).not.toHaveBeenCalled()
    // the next tap is a plain one
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('does not fire on a short tap, a move or a mouse', () => {
    const { row, onLongPress } = setup()
    pointer(row, 'pointerdown')
    jest.advanceTimersByTime(200)
    pointer(row, 'pointerup')
    jest.advanceTimersByTime(500)
    pointer(row, 'pointerdown')
    pointer(row, 'pointermove', { x: 20 })
    jest.advanceTimersByTime(500)
    pointer(row, 'pointerdown', { pointerType: 'mouse' })
    jest.advanceTimersByTime(500)
    expect(onLongPress).not.toHaveBeenCalled()
  })
})
