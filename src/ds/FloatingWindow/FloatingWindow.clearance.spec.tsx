/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { FloatingWindow, FloatingWindowStack } from './FloatingWindow'

const CLEARANCE = '--composer-clearance'
const SCREEN_HEIGHT = 800

beforeAll(() => {
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: SCREEN_HEIGHT
  })
  globalThis.ResizeObserver = class {
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
})

beforeEach(() => {
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const top = this.getAttribute('data-testid') === 'composer' ? 500 : 0
      return { top, bottom: top + 40, left: 0, right: 0 } as DOMRect
    })
})

afterEach(() => {
  jest.restoreAllMocks()
})

const settle = async (): Promise<void> => {
  await act(() => new Promise(resolve => setTimeout(resolve, 0)))
}

function stackOf(): HTMLElement {
  const stack = screen.getByTestId('thread-window').parentElement
  if (!stack) throw new Error('no stack')
  return stack
}

const threadWindow = (
  <FloatingWindowStack>
    <FloatingWindow
      label="Thread"
      header={<button type="button">Close thread</button>}
      isMinimized={false}
      data-testid="thread-window"
    >
      <div data-testid="composer" />
    </FloatingWindow>
  </FloatingWindowStack>
)

describe('the room the thread windows leave for the composer', () => {
  it('ignores the composer of a thread window: on a page with no room composer the window keeps its height', async () => {
    renderWithTheme(threadWindow)
    await settle()

    expect(stackOf().style.getPropertyValue(CLEARANCE)).toBe('')
  })

  it('still clears the composer of the room when the page has one', async () => {
    renderWithTheme(
      <>
        <div data-testid="composer" />
        {threadWindow}
      </>
    )
    await settle()

    expect(stackOf().style.getPropertyValue(CLEARANCE)).toBe(
      `${String(SCREEN_HEIGHT - 500 + 8)}px`
    )
  })
})
