/** @jest-environment jsdom */
import { render } from '@testing-library/react'
import { type ReactNode, useRef } from 'react'

import { useStatusAfterLastWord } from './useStatusAfterLastWord'

const rect = (o: Partial<DOMRect>): DOMRect =>
  ({
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    ...o
  }) as DOMRect

let disconnect: jest.Mock
let charRect: DOMRect | null
let measuredText: string[]

function Probe({
  children,
  isOn = true,
  body = 'x'
}: {
  children: ReactNode
  isOn?: boolean
  body?: string
}): ReactNode {
  const box = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLSpanElement>(null)
  useStatusAfterLastWord(box, status, isOn, body)
  return (
    <div ref={box} data-testid="box" style={{ position: 'relative' }}>
      {children}
      <span ref={status} data-flat-status data-testid="status">
        10:42
      </span>
    </div>
  )
}

function renderProbe(ui: ReactNode): { box: HTMLElement; status: HTMLElement } {
  const view = render(ui)
  return { box: view.getByTestId('box'), status: view.getByTestId('status') }
}

// Box at x=100, 200 wide; status 40 x 10. Last char ends at x=150, line top 20,
// height 10: line right 50, so the status goes at left 58 (gap 8), top 20.
function layout(): void {
  const proto = HTMLElement.prototype
  jest.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.dataset.testid === 'box'
      ? rect({ left: 100, top: 0, width: 200, height: 40 })
      : rect({ width: 40, height: 10 })
  })
}

beforeEach(() => {
  disconnect = jest.fn()
  charRect = rect({ right: 150, top: 20, height: 10 })
  measuredText = []
  globalThis.ResizeObserver = class implements ResizeObserver {
    constructor(private readonly cb: ResizeObserverCallback) {}
    observe(): void {
      this.cb([], this)
    }
    unobserve = jest.fn()
    disconnect = disconnect
  }
  const rangeProto = Object.getPrototypeOf(document.createRange()) as Range
  rangeProto.getClientRects = function (this: Range) {
    measuredText.push(this.toString())
    const list = charRect ? [charRect] : []
    return Object.assign(list, { item: (i: number) => list[i] ?? null })
  }
  layout()
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'ResizeObserver')
  jest.restoreAllMocks()
})

describe('useStatusAfterLastWord', () => {
  it('puts the status right after the last character when the line has room', () => {
    const { status } = renderProbe(<Probe>Hello world</Probe>)
    expect(status.style.left).toBe('58px')
    expect(status.style.top).toBe('20px')
    expect(status.style.right).toBe('auto')
    expect(status.style.bottom).toBe('auto')
  })

  it('follows the last text of nested marks', () => {
    const { status } = renderProbe(
      <Probe>
        <p>One</p>
        <p>
          Two <b>three</b>
        </p>
      </Probe>
    )
    expect(measuredText).toEqual(['e'])
    expect(status.style.left).toBe('58px')
  })

  it('ignores trailing whitespace of the text', () => {
    renderProbe(<Probe>{'Hello   '}</Probe>)
    expect(measuredText).toEqual(['o'])
  })

  it('never takes the text of the status itself as the last word', () => {
    renderProbe(<Probe>Hello</Probe>)
    expect(measuredText).toEqual(['o'])
    expect(measuredText).not.toContain('2')
  })

  it('keeps its place at the bottom right when the line is full', () => {
    charRect = rect({ right: 290, top: 20, height: 10 })
    const { status } = renderProbe(<Probe>Hello</Probe>)
    expect(status.style.left).toBe('')
    expect(status.style.top).toBe('')
    expect(status.style.right).toBe('')
    expect(status.style.bottom).toBe('')
  })

  it.each(['pre', 'blockquote', 'table'])(
    'keeps its place when the text ends inside %s',
    tag => {
      const inner =
        tag === 'table' ? (
          <table>
            <tbody>
              <tr>
                <td>code</td>
              </tr>
            </tbody>
          </table>
        ) : tag === 'pre' ? (
          <pre>code</pre>
        ) : (
          <blockquote>code</blockquote>
        )
      const { status } = renderProbe(<Probe>{inner}</Probe>)
      expect(status.style.left).toBe('')
      expect(status.style.top).toBe('')
    }
  )

  it('follows the last word of the last list item when the line has room', () => {
    const { status } = renderProbe(
      <Probe>
        <p>Todo:</p>
        <ul>
          <li>one</li>
          <li>two</li>
        </ul>
      </Probe>
    )
    expect(measuredText).toEqual(['o'])
    expect(status.style.left).toBe('58px')
    expect(status.style.top).toBe('20px')
    expect(status.style.right).toBe('auto')
    expect(status.style.bottom).toBe('auto')
  })

  it('keeps its place when there is no text', () => {
    const { status } = renderProbe(<Probe>{'   '}</Probe>)
    expect(status.style.left).toBe('')
    expect(status.style.right).toBe('')
  })

  it('keeps its place when the last character has no box', () => {
    charRect = null
    const { status } = renderProbe(<Probe>Hello</Probe>)
    expect(status.style.left).toBe('')
  })

  it('does nothing when it is off', () => {
    const { status } = renderProbe(<Probe isOn={false}>Hello</Probe>)
    expect(status.style.left).toBe('')
    expect(measuredText).toEqual([])
  })

  it('measures again for a new body', () => {
    const view = render(<Probe body="a">Hello</Probe>)
    expect(measuredText).toHaveLength(1)
    view.rerender(<Probe body="b">Hello</Probe>)
    expect(measuredText).toHaveLength(2)
  })

  it('does nothing without ResizeObserver', () => {
    Reflect.deleteProperty(globalThis, 'ResizeObserver')
    const { status } = renderProbe(<Probe>Hello</Probe>)
    expect(status.style.left).toBe('')
  })

  it('stops observing on unmount', () => {
    const view = render(<Probe>Hello</Probe>)
    expect(disconnect).not.toHaveBeenCalled()
    view.unmount()
    expect(disconnect).toHaveBeenCalledTimes(1)
  })
})
