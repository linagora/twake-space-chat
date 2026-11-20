/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { scrollbarStyles } from '@/test/barShownOnScroll'
import { renderWithTheme } from '@/test/renderWithTheme'

import { Stack } from './Stack'

function scrollTo(element: HTMLElement, top: number): void {
  Object.defineProperty(element, 'scrollTop', {
    value: top,
    configurable: true
  })
  fireEvent.scroll(element)
}

// A box 100 px high with 1000 px of content: 80 % is reached at scrollTop 700
function setSizes(element: HTMLElement): void {
  Object.defineProperty(element, 'clientHeight', { value: 100 })
  Object.defineProperty(element, 'scrollHeight', { value: 1000 })
}

describe('Stack scroll callbacks', () => {
  it('tells onScroll the scrollTop at each scroll', () => {
    const onScroll = jest.fn()
    renderWithTheme(<Stack scroll data-testid="box" onScroll={onScroll} />)
    const box = screen.getByTestId('box')

    scrollTo(box, 40)
    scrollTo(box, 90)

    expect(onScroll.mock.calls).toEqual([[40], [90]])
  })

  it('calls both onScroll and onNearEnd near the bottom', () => {
    const onScroll = jest.fn()
    const onNearEnd = jest.fn()
    renderWithTheme(
      <Stack
        scroll
        data-testid="box"
        onScroll={onScroll}
        onNearEnd={onNearEnd}
      />
    )
    const box = screen.getByTestId('box')
    setSizes(box)

    scrollTo(box, 800)

    expect(onScroll).toHaveBeenCalledWith(800)
    expect(onNearEnd).toHaveBeenCalledTimes(1)
  })

  it('calls onScroll but not onNearEnd far from the bottom', () => {
    const onScroll = jest.fn()
    const onNearEnd = jest.fn()
    renderWithTheme(
      <Stack
        scroll
        data-testid="box"
        onScroll={onScroll}
        onNearEnd={onNearEnd}
      />
    )
    const box = screen.getByTestId('box')
    setSizes(box)

    scrollTo(box, 100)

    expect(onScroll).toHaveBeenCalledWith(100)
    expect(onNearEnd).not.toHaveBeenCalled()
  })

  it('calls onNearEnd at exactly 80 % of the content, not just before', () => {
    const onNearEnd = jest.fn()
    renderWithTheme(<Stack scroll data-testid="box" onNearEnd={onNearEnd} />)
    const box = screen.getByTestId('box')
    setSizes(box)

    scrollTo(box, 699)
    expect(onNearEnd).not.toHaveBeenCalled()
    scrollTo(box, 700)

    expect(onNearEnd).toHaveBeenCalledTimes(1)
  })

  // Clément, 2026-11-19: only the conversation, the room list and the side
  // pane hide their bar at rest; the scrolling box of a dialog or a menu
  // keeps its bar as before
  it('leaves a plain scrolling box alone: no mark of a scroll, its bar always there', () => {
    renderWithTheme(<Stack scroll data-testid="box" />)
    const box = screen.getByTestId('box')

    scrollTo(box, 40)

    expect(box.hasAttribute('data-scrolling')).toBe(false)
    const styles = scrollbarStyles(box)
    expect(styles.rest).toMatch(/overflow-y:\s*auto/)
    expect(styles.rest).not.toMatch(
      /scrollbar-color:\s*transparent transparent/
    )
  })

  it('still calls onNearEnd alone near the bottom', () => {
    const onNearEnd = jest.fn()
    renderWithTheme(<Stack scroll data-testid="box" onNearEnd={onNearEnd} />)
    const box = screen.getByTestId('box')
    setSizes(box)

    scrollTo(box, 800)

    expect(onNearEnd).toHaveBeenCalledTimes(1)
  })
})
