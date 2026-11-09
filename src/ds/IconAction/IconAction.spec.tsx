/** @jest-environment jsdom */
// Clément, 2026-11-09: the unread badges go back to blue, the bell's too
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { IconAction } from './IconAction'

describe('IconAction, the count on its corner', () => {
  it('the count of the bell is blue, not red', () => {
    renderWithTheme(
      <IconAction label="Activity" badge={{ count: 2, label: '2 mentions' }} />
    )

    const badge = screen.getByRole('img', { name: '2 mentions' })
    expect(badge.textContent).toBe('2')
    expect(getComputedStyle(badge).backgroundColor).toBe(
      'var(--twake-palette-primary-main)'
    )
  })

  it('shows no count at 0', () => {
    renderWithTheme(
      <IconAction label="Activity" badge={{ count: 0, label: 'nothing' }} />
    )

    expect(screen.queryByRole('img', { name: 'nothing' })).toBeNull()
  })
})
