/** @jest-environment jsdom */
import { act, fireEvent } from '@testing-library/react'
import { createRef } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { valueOf } from '@/test/touchScreen'

import { moveToBottom, Timeline } from './Timeline'

const SCROLL_HEIGHT = 1000
const CLIENT_HEIGHT = 500
const BOTTOM = SCROLL_HEIGHT - CLIENT_HEIGHT

let resized = (): void => undefined
const QUIET_MS = 1000

function wait(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resized = () => {
        callback([], this)
      }
    }
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
  setVisibility('visible')
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

function open(
  isAtBottom: boolean,
  { withStuck = true }: { withStuck?: boolean } = {}
): {
  element: HTMLDivElement
  size: { scrollHeight: number; clientHeight: number; scrollTop: number }
  atBottom: { current: boolean }
  onStuck: jest.Mock
} {
  const onStuck = jest.fn()
  const scroller = createRef<HTMLDivElement>()
  const atBottom = { current: isAtBottom }
  renderWithTheme(
    <Timeline
      label="Messages"
      scroller={scroller}
      atBottom={atBottom}
      {...(withStuck && { onStuck })}
    >
      <p>hello</p>
    </Timeline>
  )
  const element = scroller.current
  if (!element) throw new Error('no scroller')
  const size = {
    scrollHeight: SCROLL_HEIGHT,
    clientHeight: CLIENT_HEIGHT,
    scrollTop: BOTTOM
  }
  for (const key of ['scrollHeight', 'clientHeight'] as const) {
    Object.defineProperty(element, key, { get: () => size[key] })
  }
  Object.defineProperty(element, 'scrollTop', {
    get: () => size.scrollTop,
    set: (value: number) => {
      size.scrollTop = Math.max(0, Math.min(value, BOTTOM))
    }
  })
  return { element, size, atBottom, onStuck }
}

describe('a Timeline that thinks the reader is at the bottom but is not', () => {
  it('scrolls back to the bottom once the list has been quiet for a second after a resize left it 16 px or more above', () => {
    const { size, onStuck } = open(true)
    resized()
    size.scrollTop = BOTTOM - 22

    wait(QUIET_MS - 1)
    expect(size.scrollTop).toBe(BOTTOM - 22)
    expect(onStuck).not.toHaveBeenCalled()

    wait(1)
    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledTimes(1)
    expect(onStuck).toHaveBeenCalledWith('resize')
  })

  it('restarts the wait when a second resize comes within the second', () => {
    const { size, onStuck } = open(true)
    resized()
    wait(600)
    resized()
    size.scrollTop = BOTTOM - 22

    wait(600)
    expect(size.scrollTop).toBe(BOTTOM - 22)
    expect(onStuck).not.toHaveBeenCalled()

    wait(400)
    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledWith('resize')
  })

  it('reports nothing when a transient gap is fixed by a later resize', () => {
    const { size, onStuck } = open(true)
    resized()
    size.scrollTop = BOTTOM - 22
    wait(500)

    resized()
    wait(QUIET_MS * 2)

    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('counts a view exactly 16 px above the bottom as stuck', () => {
    const { size, onStuck } = open(true)
    resized()
    size.scrollTop = BOTTOM - 16

    wait(QUIET_MS)

    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledWith('resize')
  })

  it('does not count a view 15 px above the bottom, on the focus either', () => {
    const { size, onStuck } = open(true)
    resized()
    size.scrollTop = BOTTOM - 15

    wait(QUIET_MS)
    fireEvent.focus(window)

    expect(size.scrollTop).toBe(BOTTOM - 15)
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('counts a view exactly 16 px above the bottom as stuck when the window gets the focus', () => {
    const { size, onStuck } = open(true)
    size.scrollTop = BOTTOM - 16

    fireEvent.focus(window)

    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledWith('focus')
  })

  it('still scrolls back without anyone to tell', () => {
    const { size } = open(true, { withStuck: false })
    size.scrollTop = 100

    fireEvent.focus(window)
    expect(size.scrollTop).toBe(BOTTOM)

    size.scrollTop = 100
    resized()
    size.scrollTop = 100
    wait(QUIET_MS)
    expect(size.scrollTop).toBe(BOTTOM)
  })

  it('scrolls back when the tab becomes visible again', () => {
    const { size, onStuck } = open(true)
    size.scrollTop = 100

    fireEvent(document, new Event('visibilitychange'))

    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledWith('visible')
  })

  it('does nothing when the tab becomes hidden', () => {
    const { size, onStuck } = open(true)
    size.scrollTop = 100
    setVisibility('hidden')

    fireEvent(document, new Event('visibilitychange'))

    expect(size.scrollTop).toBe(100)
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('scrolls back when the window gets the focus', () => {
    const { size, onStuck } = open(true)
    size.scrollTop = 100

    fireEvent.focus(window)

    expect(size.scrollTop).toBe(BOTTOM)
    expect(onStuck).toHaveBeenCalledWith('focus')
  })

  it('does not touch a reader who went up, on any of the three', () => {
    const { size, atBottom, onStuck } = open(false)
    size.scrollTop = 100

    resized()
    wait(QUIET_MS)
    fireEvent(document, new Event('visibilitychange'))
    fireEvent.focus(window)

    expect(atBottom.current).toBe(false)
    expect(size.scrollTop).toBe(100)
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('does not touch a list that is put away (no height)', () => {
    const { size, onStuck } = open(true)
    size.scrollTop = 100
    size.clientHeight = 0

    resized()
    wait(QUIET_MS)
    fireEvent(document, new Event('visibilitychange'))
    fireEvent.focus(window)

    expect(size.scrollTop).toBe(100)
    expect(onStuck).not.toHaveBeenCalled()
  })
})

describe('the scroller and the browser scroll anchoring', () => {
  const anchor = (element: HTMLElement): string =>
    valueOf(element, 'overflow-anchor') ?? ''

  it('turns the anchoring off while the reader is at the bottom, back on once they leave it, off again when they return', () => {
    const { element, size } = open(true)
    expect(anchor(element)).toBe('none')

    size.scrollTop = 100
    fireEvent.scroll(element)
    expect(['', 'auto']).toContain(anchor(element))

    size.scrollTop = BOTTOM
    fireEvent.scroll(element)
    expect(anchor(element)).toBe('none')
  })

  it('keeps the anchoring on for a reader who opens the list away from the bottom', () => {
    const { element } = open(false)

    expect(['', 'auto']).toContain(anchor(element))
  })

  it('turns it off when a resize finds the reader back at the bottom, with no scroll event', () => {
    const { element, atBottom } = open(false)

    resized()

    expect(atBottom.current).toBe(true)
    expect(anchor(element)).toBe('none')
  })

  it('turns it off when the owner moves the reader to the bottom', () => {
    const { element, atBottom } = open(false)

    moveToBottom(element, atBottom)

    expect(anchor(element)).toBe('none')
  })
})
