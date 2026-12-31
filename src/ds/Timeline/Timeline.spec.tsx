/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'
import { createRef, Profiler } from 'react'

import { itShowsItsBarWhileScrolling } from '@/test/barShownOnScroll'
import { px, resolvePx } from '@/test/cssPx'
import { bottomStops, headerFade, topStops } from '@/test/maskStops'
import { renderWithTheme } from '@/test/renderWithTheme'
import { valueOf } from '@/test/touchScreen'

import { moveToBottom, Timeline } from './Timeline'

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

function length(value: string): number {
  if (value === 'var(--twake-spacing)') return 8
  const spacing = /^calc\(([\d.]+) \* var\(--twake-spacing\)\)$/.exec(value)
  return spacing ? Number(spacing[1]) * 8 : px(value || '0')
}

function observeResizes(): () => void {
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
  return () => {
    resized()
  }
}

function renderLaidOut(
  isAtBottom: boolean,
  layout: { scrollHeight: number; clientHeight: number }
): {
  element: HTMLDivElement
  size: { scrollHeight: number; clientHeight: number; scrollTop: number }
  atBottom: { current: boolean }
  onScroll: jest.Mock
  resized: () => void
} {
  const resized = observeResizes()
  const onScroll = jest.fn()
  const scroller = createRef<HTMLDivElement>()
  const atBottom = { current: isAtBottom }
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
  const size = { ...layout, scrollTop: 0 }
  for (const key of ['scrollHeight', 'clientHeight'] as const) {
    Object.defineProperty(element, key, { get: () => size[key] })
  }
  Object.defineProperty(element, 'scrollTop', {
    get: () => size.scrollTop,
    set: (value: number) => {
      size.scrollTop = Math.max(
        0,
        Math.min(value, size.scrollHeight - size.clientHeight)
      )
    }
  })
  return { element, size, atBottom, onScroll, resized }
}

function elementOrThrow(element: HTMLElement | null): HTMLElement {
  if (!element) throw new Error('no parent element')
  return element
}

describe('Timeline', () => {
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

  it('cuts nothing at the very bottom of the list: no fade there', () => {
    const { element, size } = renderLaidOut(true, {
      scrollHeight: 1000,
      clientHeight: 100
    })

    expect(
      getComputedStyle(screen.getByTestId('timeline')).getPropertyValue(
        'mask-image'
      )
    ).toBe('')
    element.scrollTop = size.scrollHeight
    fireEvent.scroll(element)

    expect(
      size.scrollHeight - size.scrollTop - size.clientHeight
    ).toBeLessThanOrEqual(1)
    expect(getComputedStyle(element).getPropertyValue('mask-image')).toBe('')
  })

  it('fades the messages out softly over the last 16 px above the composer while scrolled up', () => {
    const { element } = renderLaidOut(false, {
      scrollHeight: 1000,
      clientHeight: 100
    })

    fireEvent.scroll(element)

    const mask = getComputedStyle(element).getPropertyValue('mask-image')
    expect(mask).toMatch(/^linear-gradient\(to bottom,/)
    expect(mask).toMatch(/#000(000)?|black|rgb\(0, 0, 0\)|rgba\(0, 0, 0, 1\)/)
    expect(mask).toMatch(/calc\(100% - 16px\)|calc\(100% - 1rem\)/)
    expect(mask).toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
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
    expect(
      screen.getByTestId('jump-to-latest').closest('.MuiBadge-root')
        ?.textContent
    ).toBe('')
  })

  it('tells the reader the bottom came to them when the list shrinks', () => {
    const resized = observeResizes()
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

    resized()

    expect(onScroll).toHaveBeenCalledWith(true)
  })

  it('does not take a list put away for a reader at the bottom', () => {
    const resized = observeResizes()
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
    Object.defineProperty(scroller.current, 'clientHeight', { value: 0 })

    resized()

    expect(onScroll).not.toHaveBeenCalled()
  })

  it('stays at the bottom when its content grows before the scroll event of its own pin', () => {
    const { element, size, atBottom, onScroll, resized } = renderLaidOut(true, {
      scrollHeight: 1000,
      clientHeight: 500
    })
    resized()
    expect(size.scrollTop).toBe(500)

    size.scrollHeight = 1046
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
    expect(size.scrollTop).toBe(546)

    size.scrollTop = 550
    size.scrollHeight = 1200
    fireEvent.scroll(element)
    expect(atBottom.current).toBe(false)
  })

  it('stays at the bottom when its content grows before the scroll event of a move to the bottom made by its owner', () => {
    const { element, size, atBottom, onScroll, resized } = renderLaidOut(true, {
      scrollHeight: 1572,
      clientHeight: 663
    })

    moveToBottom(element, atBottom)
    expect(size.scrollTop).toBe(909)
    size.scrollHeight = 1633
    fireEvent.scroll(element)
    resized()

    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
    expect(size.scrollTop).toBe(1633 - 663)
  })

  it('stays at the bottom when its owner moves there before the scroll event of its own pin', () => {
    const { element, size, atBottom, onScroll, resized } = renderLaidOut(true, {
      scrollHeight: 1511,
      clientHeight: 663
    })
    resized()
    expect(size.scrollTop).toBe(1511 - 663)

    size.scrollHeight = 1572
    moveToBottom(element, atBottom)
    expect(atBottom.current).toBe(true)
    expect(size.scrollTop).toBe(909)
    size.scrollHeight = 1633
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
    expect(size.scrollTop).toBe(1633 - 663)
  })

  it('lets the reader leave the bottom by going up before the scroll event of its pin', () => {
    const { element, size, atBottom, onScroll, resized } = renderLaidOut(true, {
      scrollHeight: 1572,
      clientHeight: 663
    })
    resized()
    expect(size.scrollTop).toBe(909)

    size.scrollTop = 700
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(false)
    expect(onScroll).toHaveBeenLastCalledWith(false)
    expect(size.scrollTop).toBe(700)
  })

  it('lets the reader leave the bottom after a move to the bottom made by its owner', () => {
    const { element, size, atBottom, onScroll } = renderLaidOut(true, {
      scrollHeight: 1572,
      clientHeight: 663
    })
    moveToBottom(element, atBottom)
    fireEvent.scroll(element)

    size.scrollTop = 600
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(false)
    expect(onScroll).toHaveBeenLastCalledWith(false)
    expect(size.scrollTop).toBe(600)
  })

  it('stays at the bottom through two moves of its owner there in a row', () => {
    const { element, size, atBottom, onScroll } = renderLaidOut(true, {
      scrollHeight: 1572,
      clientHeight: 663
    })
    moveToBottom(element, atBottom)
    size.scrollHeight = 1633
    fireEvent.scroll(element)
    expect(size.scrollTop).toBe(970)
    fireEvent.scroll(element)

    size.scrollHeight = 1700
    moveToBottom(element, atBottom)
    size.scrollHeight = 1716
    fireEvent.scroll(element)

    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
    expect(size.scrollTop).toBe(1716 - 663)
  })

  it('is at the bottom again for a reader who scrolls back to less than 16 px from it', () => {
    const { element, size, atBottom, onScroll } = renderLaidOut(false, {
      scrollHeight: 1000,
      clientHeight: 500
    })
    size.scrollTop = 200
    fireEvent.scroll(element)
    expect(atBottom.current).toBe(false)

    size.scrollTop = 484
    fireEvent.scroll(element)
    expect(atBottom.current).toBe(false)
    expect(onScroll).toHaveBeenLastCalledWith(false)

    size.scrollTop = 485
    fireEvent.scroll(element)
    expect(atBottom.current).toBe(true)
    expect(onScroll).toHaveBeenLastCalledWith(true)
  })

  itShowsItsBarWhileScrolling(() => {
    renderTimeline(null)
    return screen.getByRole('log', { name: 'Messages' })
  })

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

  it('keeps 8 px under the last message, the composer brings the rest, and 16 px at the top', () => {
    renderTimeline(null)
    const list = screen.getByTestId('timeline')
    const space = (side: 'paddingTop' | 'paddingBottom'): number => {
      let total = length(getComputedStyle(list)[side])
      let node = screen.getByText('hello').parentElement
      while (node && node !== list) {
        total += length(getComputedStyle(node)[side])
        node = node.parentElement
      }
      return total
    }

    expect(space('paddingTop')).toBe(16)
    expect(space('paddingBottom')).toBe(8)
  })

  it('keeps as much space at the top and at the bottom of a centred list', () => {
    renderWithTheme(
      <Timeline
        label="Messages"
        scroller={createRef()}
        atBottom={{ current: true }}
        isCentered
      >
        <p>hello</p>
      </Timeline>
    )
    const style = getComputedStyle(screen.getByTestId('timeline'))

    expect(length(style.paddingTop)).toBe(16)
    expect(length(style.paddingBottom)).toBe(16)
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

describe('Timeline under a composer that floats over it (a phone, 2026-12-09)', () => {
  function renderFloated(floats: boolean): HTMLElement {
    renderWithTheme(
      <div
        data-testid="frame"
        {...(floats ? { 'data-composer-floats': '' } : {})}
        style={{ '--composer-height': '96px' } as React.CSSProperties}
      >
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: true }}
        >
          <p>hello</p>
        </Timeline>
      </div>
    )
    return elementOrThrow(screen.getByText('hello').parentElement)
  }

  const box = (): HTMLElement =>
    elementOrThrow(screen.getByTestId('timeline').parentElement)

  it('runs under the composer: its bottom edge goes down by the height of the composer', () => {
    renderFloated(true)

    expect(getComputedStyle(box()).marginBottom).toBe(
      'calc(-1 * var(--composer-height, 0px))'
    )
  })

  it('keeps room under the last message for the composer, plus the usual 8 px', () => {
    const content = renderFloated(true)

    expect(resolvePx(content, getComputedStyle(content).paddingBottom)).toBe(
      96 + 8
    )
  })

  it('fades the last 40 px of the page, behind the composer, not above it', () => {
    renderFloated(true)
    const scroller = screen.getByTestId('timeline')
    scroller.setAttribute('data-faded', '')

    const mask = getComputedStyle(scroller).maskImage
    expect(mask).toMatch(/#000 calc\(100% - 40px\), transparent/)
    expect(mask).not.toContain('--composer-height')
  })

  it('keeps the usual 16 px fade where the composer does not float', () => {
    renderFloated(false)
    const scroller = screen.getByTestId('timeline')
    scroller.setAttribute('data-faded', '')

    const mask = getComputedStyle(scroller).maskImage
    expect(mask).toMatch(/#000 calc\(100% - 16px\), transparent/)
    expect(mask).not.toContain('--composer-height')
  })

  function renderWithJump(floats: boolean): HTMLElement {
    observeResizes()
    renderWithTheme(
      <div
        {...(floats ? { 'data-composer-floats': '' } : {})}
        style={{ '--composer-height': '96px' } as React.CSSProperties}
      >
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: false }}
          newBelow={{
            label: 'Jump to latest',
            count: 0,
            countLabel: 'new messages',
            onClick: jest.fn()
          }}
        >
          <p>hello</p>
        </Timeline>
      </div>
    )
    return elementOrThrow(
      screen.getByTestId('jump-to-latest').closest('.MuiBadge-root')
        ?.parentElement ?? null
    )
  }

  it('lifts the round buttons above the composer: their bottom adds its height', () => {
    const stack = renderWithJump(true)
    expect(resolvePx(stack, getComputedStyle(stack).bottom)).toBe(96 + 16)
  })

  it('keeps the round buttons at the usual place where the composer does not float', () => {
    const stack = renderWithJump(false)

    expect(resolvePx(stack, getComputedStyle(stack).bottom)).toBe(16)
  })

  it('is untouched where the composer does not float', () => {
    const content = renderFloated(false)

    expect(getComputedStyle(box()).marginBottom).toBe('')
    expect(length(getComputedStyle(content).paddingBottom)).toBe(8)
  })
})

describe('Timeline under a floating header', () => {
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

  function renderUnderHeader(isAtBottom: boolean): HTMLElement {
    const scroller = createRef<HTMLDivElement>()
    renderWithTheme(
      <Timeline
        label="Messages"
        scroller={scroller}
        atBottom={{ current: isAtBottom }}
        topInset={56}
      >
        <p>hello</p>
      </Timeline>
    )
    const element = screen.getByTestId('timeline')
    if (!isAtBottom) element.setAttribute('data-faded', '')
    return element
  }

  it('fades what scrolls under the header: the mask is transparent at the top, even at the bottom of the list', () => {
    const element = renderUnderHeader(true)

    const stops = topStops(
      getComputedStyle(element).getPropertyValue('mask-image')
    )
    expect(stops[0]).toEqual([0, 0])
    expect(stops[stops.length - 1]?.[1]).toBe(1)
  })

  it('fades under the header and above the composer at once while scrolled up', () => {
    const element = renderUnderHeader(false)

    const mask = getComputedStyle(element).getPropertyValue('mask-image')
    expect(topStops(mask)[0]).toEqual([0, 0])
    expect(bottomStops(mask)).toEqual([
      [16, 1],
      [0, 0]
    ])
  })

  it.each([56, 48])(
    'fades the messages progressively behind a header of %i px, not hidden down to its foot',
    header => {
      const scroller = createRef<HTMLDivElement>()
      renderWithTheme(
        <Timeline
          label="Messages"
          scroller={scroller}
          atBottom={{ current: true }}
          topInset={header}
        >
          <p>hello</p>
        </Timeline>
      )

      const mask = getComputedStyle(
        screen.getByTestId('timeline')
      ).getPropertyValue('mask-image')
      expect(topStops(mask)).toEqual(headerFade(header))
    }
  )

  it('fades the top and the bottom together for a 56 px header and a floating composer, scrolled up', () => {
    renderWithTheme(
      <div data-composer-floats="">
        <Timeline
          label="Messages"
          scroller={createRef<HTMLDivElement>()}
          atBottom={{ current: false }}
          topInset={56}
        >
          <p>hello</p>
        </Timeline>
      </div>
    )
    const element = screen.getByTestId('timeline')
    element.setAttribute('data-faded', '')

    const mask = getComputedStyle(element).getPropertyValue('mask-image')
    expect(topStops(mask)).toEqual([
      [0, 0],
      [16, 0],
      [32, 0.05],
      [48, 0.15],
      [64, 1]
    ])
    expect(bottomStops(mask)).toEqual([
      [40, 1],
      [0, 0]
    ])
  })

  it('starts the first message below the header, the 56 px of the header and 16 px more', () => {
    const element = renderUnderHeader(true)

    expect(getComputedStyle(element).paddingTop).toBe('72px')
  })
})

describe('Timeline in a tab of Teams, whose store refuses an overlap', () => {
  const maskOf = (isAtBottom: boolean): string => {
    document.documentElement.setAttribute('data-teams-tab', '')
    renderWithTheme(
      <div data-composer-floats="">
        <Timeline
          label="Messages"
          scroller={createRef()}
          atBottom={{ current: isAtBottom }}
          topInset={56}
        >
          <p>hello</p>
        </Timeline>
      </div>
    )
    const element = screen.getByTestId('timeline')
    element.toggleAttribute('data-faded', !isAtBottom)
    const mask = getComputedStyle(element).getPropertyValue('mask-image')
    document.documentElement.removeAttribute('data-teams-tab')
    return mask
  }

  it.each([true, false])(
    'hides the messages up to the foot of the header, at the bottom: %s',
    isAtBottom => {
      expect(topStops(maskOf(isAtBottom)).slice(0, 2)).toEqual([
        [48, 0],
        [64, 1]
      ])
    }
  )

  it('hides them from the top of the composer down, scrolled up', () => {
    const composer = 'var(--composer-height, 0px)'

    expect(maskOf(false)).toContain(
      `#000 calc(100% - ${composer} - 16px), transparent calc(100% - ${composer})`
    )
  })

  it('leaves the last message whole', () => {
    expect(maskOf(true)).not.toContain('--composer-height')
  })
})

describe('Timeline as a size container', () => {
  it('is a container of its width named timeline', () => {
    renderTimeline(null)
    const log = screen.getByRole('log', { name: 'Messages' })
    expect(valueOf(log, 'container-type')).toBe('inline-size')
    expect(valueOf(log, 'container-name')).toBe('timeline')
  })
})
