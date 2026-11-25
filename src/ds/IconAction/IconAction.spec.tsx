/** @jest-environment jsdom */
// A button drawn as an icon, named by its tooltip (AGENTS.md, Accessibility).
// Where a caller places it in a flex row (order, align-self, margins given in
// `sx`), the row places it there: the Markdown eye of the composer, given
// `order: 1`, showed at the left of the row on 0.18.0 instead of at its top
// right (Clément, 2026-11-25). The layout engine places the direct child of
// the flex container, so that is the element these specs read.
import { fireEvent, screen } from '@testing-library/react'

import { Box } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { IconAction } from './IconAction'

const renderInRow = (onClick: () => void = () => undefined): HTMLElement => {
  renderWithTheme(
    <Box data-testid="row" sx={{ display: 'flex' }}>
      <IconAction
        label="Preview"
        onClick={onClick}
        sx={{ order: 1, alignSelf: 'flex-start', mr: 1 }}
      >
        <span aria-hidden>o</span>
      </IconAction>
      <span>text</span>
    </Box>
  )
  const item = screen.getByTestId('row').firstElementChild
  if (!(item instanceof HTMLElement)) throw new Error('no flex item')
  return item
}

const button = (): HTMLElement =>
  screen.getByRole('button', { name: 'Preview' })

describe('IconAction, placed in a flex row by its sx', () => {
  it('the row orders it where its sx says (order 1: after the others)', () => {
    const item = renderInRow()

    expect(item.contains(button())).toBe(true)
    expect(getComputedStyle(item).order).toBe('1')
  })

  it('the row aligns it where its sx says (align-self flex-start: at the top)', () => {
    const item = renderInRow()

    expect(getComputedStyle(item).alignSelf).toBe('flex-start')
  })

  it('the row keeps the margin of its sx beside it, once', () => {
    const item = renderInRow()
    // What `mr: 1` gives any box of the theme
    renderWithTheme(<Box data-testid="reference" sx={{ mr: 1 }} />)
    const margin = getComputedStyle(screen.getByTestId('reference')).marginRight

    expect(margin).not.toBe('')
    expect(getComputedStyle(item).marginRight).toBe(margin)
    expect(getComputedStyle(button()).marginRight).not.toBe(margin)
  })

  it('is still a button with its name, that gets the click', () => {
    const onClick = jest.fn()
    renderInRow(onClick)

    fireEvent.click(button())

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
