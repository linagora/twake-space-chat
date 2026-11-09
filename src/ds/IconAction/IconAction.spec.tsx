/** @jest-environment jsdom */
// Clément, 2026-11-09 (after a preview, reverses the « all blue » of D615 for
// alerts): a colour says what the badge means. The count of the bell targets
// the user: red, its text in the contrast colour of red, with a 2 px ring of
// the page around it, as it sits on an icon.
import { screen } from '@testing-library/react'

import { ON_RED, RED, drawnPills, hasPageRing } from '@/test/badge'
import { renderWithTheme } from '@/test/renderWithTheme'

import { IconAction } from './IconAction'

const renderBell = (): void => {
  renderWithTheme(
    <IconAction label="Activity" badge={{ count: 2, label: '2 mentions' }} />
  )
}

describe('IconAction, the count on its corner', () => {
  it('the count of the bell is red, its text in the contrast colour of red', () => {
    renderBell()

    expect(drawnPills(screen.getByRole('img', { name: '2 mentions' }))).toEqual(
      [{ text: '2', background: RED, color: ON_RED }]
    )
  })

  it('the count of the bell has a 2 px ring of the page around it', () => {
    renderBell()

    expect(hasPageRing(screen.getByRole('img', { name: '2 mentions' }))).toBe(
      true
    )
  })

  it('shows no count at 0', () => {
    renderWithTheme(
      <IconAction label="Activity" badge={{ count: 0, label: 'nothing' }} />
    )

    expect(screen.queryByRole('img', { name: 'nothing' })).toBeNull()
  })
})
