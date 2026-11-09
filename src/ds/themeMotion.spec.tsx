/** @jest-environment jsdom */
// The motion the theme of the app (src/app/theme.ts) sets for every MUI
// component (Emil skills
// audit, Dxxx):
// - a tooltip waits 1 s; once one shows, its neighbours show at once (the
//   toolbar reads faster);
// - with « reduce motion », MUI transitions take no time at all: the CSS of
//   the theme already stopped the picture, now nothing waits for it either
//   (focus, closing, the backdrop that takes the next click).
import { act, fireEvent, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { Popover } from '@linagora/twake-mui'

import {
  fadesAndMovesOf,
  preferReducedMotion,
  withAncestors
} from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { IconAction } from './IconAction/IconAction'

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

// jsdom lays nothing out: the popper takes its button for scrolled away
// and hides the tip from the accessibility tree; it is there all the same
const tips = (): string[] =>
  screen.queryAllByRole('tooltip', { hidden: true }).map(tip => tip.textContent)

describe('tooltips', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    renderWithTheme(
      <div role="toolbar" aria-label="Composer">
        <IconAction label="Emoji" />
        <IconAction label="Attach" />
      </div>
    )
  })

  it('wait 1 s before the first one shows', () => {
    fireEvent.mouseOver(screen.getByRole('button', { name: 'Emoji' }))
    act(() => {
      jest.advanceTimersByTime(999)
    })
    expect(tips()).toEqual([])
    act(() => {
      jest.advanceTimersByTime(1)
    })
    expect(tips()).toEqual(['Emoji'])
  })

  it('show the next one at once, moving along the toolbar', () => {
    const emoji = screen.getByRole('button', { name: 'Emoji' })
    fireEvent.mouseOver(emoji)
    act(() => {
      jest.advanceTimersByTime(1000)
    })
    fireEvent.mouseLeave(emoji)
    fireEvent.mouseOver(screen.getByRole('button', { name: 'Attach' }))
    act(() => {
      jest.advanceTimersByTime(0)
    })

    expect(tips()).toContain('Attach')
  })
})

/** A popover of MUI as tall as a real menu, opened and closed by its button. */
function Menu(): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <button
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        Open
      </button>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => {
          setAnchor(null)
        }}
      >
        <button>Inside</button>
      </Popover>
    </>
  )
}

describe('with « reduce motion »', () => {
  beforeEach(() => {
    // jsdom lays nothing out: as tall as a real menu, the time MUI takes
    // depends on the height
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(300)
  })

  it('a MUI transition takes no time to open', () => {
    preferReducedMotion(true)
    renderWithTheme(<Menu />)

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    const motions = withAncestors(
      screen.getByRole('button', { name: 'Inside' })
    ).flatMap(fadesAndMovesOf)
    expect(Math.max(0, ...motions.map(({ ms }) => ms))).toBe(0)
  })

  it('nothing waits for a MUI transition to close', () => {
    preferReducedMotion(true)
    jest.useFakeTimers()
    renderWithTheme(<Menu />)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    act(() => {
      jest.advanceTimersByTime(1000)
    })

    fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), {
      key: 'Escape'
    })
    act(() => {
      jest.advanceTimersByTime(0)
    })

    // Gone from the page, its backdrop with it
    expect(screen.queryByText('Inside')).toBeNull()
  })

  it('keeps the motion of MUI for whoever does not ask to reduce it', () => {
    preferReducedMotion(false)
    renderWithTheme(<Menu />)

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    const motions = withAncestors(
      screen.getByRole('button', { name: 'Inside' })
    ).flatMap(fadesAndMovesOf)
    expect(Math.max(0, ...motions.map(({ ms }) => ms))).toBeGreaterThan(0)
  })
})
