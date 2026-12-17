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
  const paper = screen.getByRole('dialog')
  const bar = screen.getByRole('heading').parentElement
  if (!bar) throw new Error('title bar not found')
  return { paper, bar }
}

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
