/** @jest-environment jsdom */
// On a phone the conversation scrolls behind the composer (need of Clément,
// 2026-12-09, Figma « mobile modern composer »): the composer tells its parent
// that it floats and how tall it is, so the timeline keeps room under its last
// message. Nowhere else, and nothing is left behind when it stops floating.
import { act, render, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { FloatingComposer, useIsFloating } from './FloatingComposer'

const FLOATS = 'data-composer-floats'
const HEIGHT = '--composer-height'

let observers: { callback: () => void; observed: Element[] }[] = []
let height = 0
const original = {
  observer: globalThis.ResizeObserver,
  offsetHeight: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetHeight'
  )
}
const media = (matches: boolean): Record<string, unknown> => ({
  matches,
  addListener: () => undefined,
  removeListener: () => undefined,
  addEventListener: () => undefined,
  removeEventListener: () => undefined
})
const matchMedia = window.matchMedia

beforeEach(() => {
  observers = []
  height = 0
  globalThis.ResizeObserver = class implements ResizeObserver {
    private readonly entry: {
      callback: () => void
      observed: Element[]
    }
    constructor(callback: ResizeObserverCallback) {
      this.entry = {
        callback: () => {
          callback([], this)
        },
        observed: []
      }
      observers.push(this.entry)
    }
    observe(element: Element): void {
      this.entry.observed.push(element)
    }
    unobserve(): void {
      /* unused */
    }
    disconnect(): void {
      this.entry.observed = []
    }
  }
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get: () => height
  })
})
afterEach(() => {
  globalThis.ResizeObserver = original.observer
  if (original.offsetHeight)
    Object.defineProperty(
      HTMLElement.prototype,
      'offsetHeight',
      original.offsetHeight
    )
  window.matchMedia = matchMedia
})

const resize = (to: number): void => {
  height = to
  act(() => {
    for (const { callback, observed } of observers)
      if (observed.length > 0) callback()
  })
}

const parentOf = (element: HTMLElement | null | undefined): HTMLElement => {
  if (!element) throw new Error('no parent element')
  return element
}

const parent = (): HTMLElement =>
  parentOf(
    parentOf(screen.getByTestId('composer-body').parentElement).parentElement
  )

function Harness({ initial }: { initial: boolean }): ReactElement {
  const [isFloating, setFloating] = useState(initial)
  return (
    <div data-testid="frame">
      <FloatingComposer isFloating={isFloating}>
        <div data-testid="composer-body" />
      </FloatingComposer>
      <button
        onClick={() => {
          setFloating(!isFloating)
        }}
      >
        toggle
      </button>
    </div>
  )
}

describe('FloatingComposer', () => {
  it('marks its parent as floated over, and gives it the height of the composer', () => {
    height = 96
    render(<Harness initial />)
    resize(96)

    expect(parent().hasAttribute(FLOATS)).toBe(true)
    expect(parent().style.getPropertyValue(HEIGHT)).toBe('96px')
  })

  it('follows the composer when it grows, a text or a reply opening it', () => {
    render(<Harness initial />)
    resize(56)
    resize(140)

    expect(parent().style.getPropertyValue(HEIGHT)).toBe('140px')
  })

  it('leaves its parent untouched when it does not float', () => {
    render(<Harness initial={false} />)
    resize(96)

    expect(parent().hasAttribute(FLOATS)).toBe(false)
    expect(parent().style.getPropertyValue(HEIGHT)).toBe('')
  })

  it('takes both back when it stops floating, a window grown past a phone', () => {
    render(<Harness initial />)
    resize(96)
    act(() => {
      screen.getByRole('button', { name: 'toggle' }).click()
    })

    expect(parent().hasAttribute(FLOATS)).toBe(false)
    expect(parent().style.getPropertyValue(HEIGHT)).toBe('')
  })

  it('takes both back when it leaves the screen, and watches nothing more', () => {
    const { unmount } = render(<Harness initial />)
    resize(96)
    const frame = screen.getByTestId('frame')
    unmount()

    expect(frame.hasAttribute(FLOATS)).toBe(false)
    expect(frame.style.getPropertyValue(HEIGHT)).toBe('')
    expect(observers.every(({ observed }) => observed.length === 0)).toBe(true)
  })

  it('draws no box of its own when it does not float', () => {
    render(<Harness initial={false} />)

    expect(
      getComputedStyle(
        parentOf(screen.getByTestId('composer-body').parentElement)
      ).display
    ).toBe('contents')
  })

  it('keeps the composer above the timeline when it floats', () => {
    render(<Harness initial />)
    const box = getComputedStyle(
      parentOf(screen.getByTestId('composer-body').parentElement)
    )

    expect(box.position).toBe('relative')
    expect(box.zIndex).toBe('1')
  })
})

describe('FloatingComposer as a card from 769 px up', () => {
  const inset = (box: CSSStyleDeclaration, side: string): number =>
    (parseFloat(box.getPropertyValue(`margin-${side}`)) || 0) +
    (parseFloat(box.getPropertyValue(`padding-${side}`)) || 0) +
    (parseFloat(box.getPropertyValue(side)) || 0)

  it('stands 32 px from the left and right edges of the pane and 24 px from the bottom', () => {
    window.matchMedia = jest.fn().mockReturnValue(media(false))
    renderWithTheme(
      <div>
        <FloatingComposer isFloating>
          <div data-testid="composer-body" />
        </FloatingComposer>
      </div>
    )
    const box = getComputedStyle(
      parentOf(screen.getByTestId('composer-body').parentElement)
    )

    expect(inset(box, 'left')).toBe(32)
    expect(inset(box, 'right')).toBe(32)
    expect(inset(box, 'bottom')).toBe(24)
  })

  // The timeline is told `offsetHeight` of this box (--composer-height) and
  // runs under it. offsetHeight leaves margins out, so the 24 px under the
  // card must be padding, or a band of plain background shows under it and
  // the conversation stops short of the bottom of the page.
  it('counts its 32 px / 24 px insets in the height the timeline is told, so the conversation reaches the bottom of the page', () => {
    window.matchMedia = jest.fn().mockReturnValue(media(false))
    renderWithTheme(
      <div>
        <FloatingComposer isFloating>
          <div data-testid="composer-body" />
        </FloatingComposer>
      </div>
    )
    const box = getComputedStyle(
      parentOf(screen.getByTestId('composer-body').parentElement)
    )

    for (const side of ['top', 'right', 'bottom', 'left'])
      expect(parseFloat(box.getPropertyValue(`margin-${side}`)) || 0).toBe(0)
    expect(box.paddingTop).toBe('0px')
    expect(box.paddingRight).toBe('32px')
    expect(box.paddingBottom).toBe('24px')
    expect(box.paddingLeft).toBe('32px')
  })
})

describe('useIsFloating', () => {
  function Probe({ layout }: { layout: 'new' | 'classic' }): ReactElement {
    return <p>{useIsFloating(layout) ? 'floats' : 'stays'}</p>
  }
  const shown = (layout: 'new' | 'classic', isPhone: boolean): string => {
    window.matchMedia = jest.fn().mockReturnValue(media(isPhone))
    renderWithTheme(<Probe layout={layout} />)
    return screen.getByRole('paragraph').textContent
  }

  it('floats on a phone with the new composer', () => {
    expect(shown('new', true)).toBe('floats')
  })
  it('does not float on a phone with the classic composer', () => {
    expect(shown('classic', true)).toBe('stays')
  })
  it('floats from 769 px up with the new composer (Swann, 2026-12-11)', () => {
    expect(shown('new', false)).toBe('floats')
  })
  it('does not float from 769 px up with the classic composer', () => {
    expect(shown('classic', false)).toBe('stays')
  })
})
