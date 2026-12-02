/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import {
  Dialog,
  DialogContent,
  DialogContentText,
  DialogTitle
} from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DialogTitleBar } from './DialogTitleBar'

// Clément, 2026-12-02: in a dialog with an X, the title text stood 8 px right
// of the content (440 against 432 at 1280 px; 48 against 40 at 390 px). The
// title starts where the content starts; the X keeps 8 px on the right.

function renderDialog(): { paper: HTMLElement; bar: HTMLElement } {
  renderWithTheme(
    <Dialog open aria-labelledby="t">
      <DialogTitleBar>
        <DialogTitle id="t">Leave this room</DialogTitle>
        <button type="button">Close</button>
      </DialogTitleBar>
      <DialogContent>
        <DialogContentText>Are you sure?</DialogContentText>
      </DialogContent>
    </Dialog>
  )
  // The role is on the paper itself
  const paper = screen.getByRole('dialog')
  const bar = screen.getByRole('heading').parentElement
  if (!bar) throw new Error('title bar not found')
  return { paper, bar }
}

// jsdom keeps the theme spacing as var(--twake-spacing), or a calc of it, and
// rem as rem: read them as the browser does (8 px a step, 16 px a rem)
const SPACING = 8
function px(v: string): number {
  const steps = /^calc\(\s*(-?[\d.]+)\s*\*\s*var\(--twake-spacing\)\s*\)$/.exec(
    v
  )
  if (steps?.[1]) return Number.parseFloat(steps[1]) * SPACING
  if (v === 'var(--twake-spacing)') return SPACING
  if (v.endsWith('rem')) return Number.parseFloat(v) * 16
  return Number.parseFloat(v) || 0
}

// Sum of the left paddings, borders and margins from the paper (excluded) down
// to the element: where its text starts, as jsdom has no layout
function leftOffset(paper: HTMLElement, el: HTMLElement): number {
  let total = 0
  for (let n: HTMLElement | null = el; n && n !== paper; n = n.parentElement) {
    const style = getComputedStyle(n)
    total += px(style.paddingLeft) + px(style.marginLeft)
    if (n !== el) total += px(style.borderLeftWidth)
  }
  return total
}

describe('DialogTitleBar', () => {
  it('starts its title text where the content of the dialog starts', () => {
    const { paper } = renderDialog()

    const title = screen.getByRole('heading', { name: 'Leave this room' })
    const text = screen.getByText('Are you sure?')

    expect(leftOffset(paper, title)).toBe(leftOffset(paper, text))
  })

  it('keeps 8 px on the right of the bar, for the X', () => {
    const { bar } = renderDialog()

    expect(px(getComputedStyle(bar).paddingRight)).toBe(8)
  })
})
