/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { createRef } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Timeline } from './Timeline'

function renderTimeline(count: number | null, onClick = jest.fn()): void {
  renderWithTheme(
    <Timeline
      label="Messages"
      scroller={createRef()}
      atBottom={{ current: count === null }}
      newBelow={
        count === null
          ? undefined
          : {
              label: 'Jump to latest',
              count,
              countLabel: `${String(count)} new messages, go down to them`,
              onClick
            }
      }
    >
      <p>hello</p>
    </Timeline>
  )
}

describe('Timeline', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
  })

  it('has no way down for a reader at the bottom', () => {
    renderTimeline(null)

    expect(screen.queryByTestId('jump-to-latest')).toBeNull()
  })

  it('shows the way down to a reader who went up, before any new message', () => {
    const onClick = jest.fn()
    renderTimeline(0, onClick)

    const jump = screen.getByRole('button', { name: 'Jump to latest' })
    fireEvent.click(jump)
    expect(onClick).toHaveBeenCalledTimes(1)
    // No « 0 » left in the page, even hidden
    expect(
      screen.getByTestId('jump-to-latest').closest('.MuiBadge-root')
        ?.textContent
    ).toBe('')
  })

  it('tells the reader the bottom came to them when the list shrinks', () => {
    let resized = (): void => undefined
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
    const onScroll = jest.fn()
    const scroller = createRef<HTMLDivElement>()
    renderWithTheme(
      <Timeline
        label="Messages"
        scroller={scroller}
        atBottom={{ current: false }}
        onScroll={onScroll}
      >
        <p>hello</p>
      </Timeline>
    )

    // jsdom lays nothing out: every size is 0, the bottom is at hand
    resized()

    expect(onScroll).toHaveBeenCalledWith(true)
  })

  it('stays at the bottom when its content grows before the scroll event of its own pin', () => {
    let resized = (): void => undefined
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
    const onScroll = jest.fn()
    const scroller = createRef<HTMLDivElement>()
    const atBottom = { current: true }
    renderWithTheme(
      <Timeline
        label="Messages"
        scroller={scroller}
        atBottom={atBottom}
        onScroll={onScroll}
      >
        <p>hello</p>
      </Timeline>
    )
    const element = scroller.current
    if (!element) throw new Error('no scroller')
    const size = { scrollHeight: 1000, clientHeight: 500, scrollTop: 0 }
    for (const key of ['scrollHeight', 'clientHeight'] as const) {
      Object.defineProperty(element, key, { get: () => size[key] })
    }
    Object.defineProperty(element, 'scrollTop', {
      get: () => size.scrollTop,
      set: (value: number) => {
        size.scrollTop = Math.min(value, size.scrollHeight - size.clientHeight)
      }
    })
    // The window widened: the list goes down to the bottom
    resized()
    expect(size.scrollTop).toBe(500)

    // A message laid out at its own height, 46 px over its placeholder,
    // before the scroll event of that pin
    size.scrollHeight = 1046
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
    expect(size.scrollTop).toBe(546)

    // The reader going up leaves it, even by a scroll down that a message
    // above growing undid
    size.scrollTop = 550
    size.scrollHeight = 1200
    fireEvent.scroll(element)
    expect(atBottom.current).toBe(false)
  })

  it('counts the messages that came below', () => {
    renderTimeline(3)

    expect(
      screen.queryByRole('button', {
        name: 'Jump to latest, 3 new messages, go down to them'
      })
    ).not.toBeNull()
  })

  it('keeps the first message where it was when older messages come in above it', () => {
    let resized = (): void => undefined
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
    const scroller = createRef<HTMLDivElement>()
    renderWithTheme(
      <Timeline
        label="Messages"
        scroller={scroller}
        atBottom={{ current: false }}
      >
        <div data-message data-testid="first" />
      </Timeline>
    )
    const element = scroller.current
    if (!element) throw new Error('no scroller')
    // jsdom lays nothing out: the first message sits at `position` in what
    // scrolls, until a page, 300 px high, comes in above it
    let position = 0
    // Far from the bottom
    let scrollTop = 0
    Object.defineProperty(element, 'scrollHeight', { get: () => 5000 })
    Object.defineProperty(element, 'clientHeight', { get: () => 500 })
    Object.defineProperty(element, 'scrollTop', {
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value
      }
    })
    jest
      .spyOn(screen.getByTestId('first'), 'getBoundingClientRect')
      .mockImplementation(
        () => ({ top: position - element.scrollTop }) as DOMRect
      )
    element.scrollTop = 40
    resized()
    expect(element.scrollTop).toBe(40)

    position = 300
    resized()

    expect(element.scrollTop).toBe(340)
  })
})
