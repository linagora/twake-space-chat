/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'
import { createRef, Profiler } from 'react'

import { itShowsItsBarWhileScrolling } from '@/test/barShownOnScroll'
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
  // jsdom lays nothing out: a list 100 px high (0 is a list put away)
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      value: 100
    })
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

    // jsdom lays nothing out: the content is 0 high, the bottom is at hand
    resized()

    expect(onScroll).toHaveBeenCalledWith(true)
  })

  it('does not take a list put away for a reader at the bottom', () => {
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
    // display: none
    Object.defineProperty(scroller.current, 'clientHeight', { value: 0 })

    resized()

    expect(onScroll).not.toHaveBeenCalled()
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

  // Clément, 2026-11-19 (reverses the timeline part of D255): the bar of the
  // conversation is no longer hidden for good, it shows while it scrolls
  itShowsItsBarWhileScrolling(() => {
    renderTimeline(null)
    return screen.getByRole('log', { name: 'Messages' })
  })

  // The scroll of the timeline is a hot path: showing the bar is no render
  it('draws nothing again when it scrolls, nor when its bar goes', () => {
    const onRender = jest.fn()
    renderWithTheme(
      <Profiler id="timeline" onRender={onRender}>
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: true }}
        >
          <p>hello</p>
        </Timeline>
      </Profiler>
    )
    onRender.mockClear()
    jest.useFakeTimers()
    try {
      const timeline = screen.getByRole('log', { name: 'Messages' })
      fireEvent.scroll(timeline)
      fireEvent.scroll(timeline)
      act(() => {
        jest.advanceTimersByTime(2000)
      })
    } finally {
      jest.useRealTimers()
    }

    expect(onRender).not.toHaveBeenCalled()
  })

  describe('the arrows between messages', () => {
    // Visual audit (2026-11-20): Alt+↓ from a message must reach the key of
    // the next channel (useShortcutKeys), which leaves a key already taken
    const renderMessages = (): { first: HTMLElement; second: HTMLElement } => {
      renderWithTheme(
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: true }}
        >
          {['first', 'second', 'third'].map(text => (
            <div key={text} data-message tabIndex={-1}>
              {text}
            </div>
          ))}
        </Timeline>
      )
      const first = screen.getByText('first')
      act(() => {
        first.focus()
      })
      expect(document.activeElement).toBe(first)
      return { first, second: screen.getByText('second') }
    }
    beforeAll(() => {
      Element.prototype.scrollIntoView = () => undefined
    })

    it('↓ moves the keyboard to the next message', () => {
      const { first, second } = renderMessages()

      const isLeft = fireEvent.keyDown(first, {
        key: 'ArrowDown',
        code: 'ArrowDown'
      })

      expect(isLeft).toBe(false)
      expect(document.activeElement).toBe(second)
    })

    it.each([['altKey'], ['ctrlKey'], ['metaKey']])(
      'leaves an arrow pressed with %s to the keys of the page',
      modifier => {
        const { first } = renderMessages()

        const isLeft = fireEvent.keyDown(first, {
          key: 'ArrowDown',
          code: 'ArrowDown',
          [modifier]: true
        })

        expect(isLeft).toBe(true)
        expect(document.activeElement).toBe(first)
      }
    )
  })

  it('counts the messages that came below', () => {
    renderTimeline(3)

    expect(
      screen.queryByRole('button', {
        name: 'Jump to latest, 3 new messages, go down to them'
      })
    ).not.toBeNull()
  })
})
