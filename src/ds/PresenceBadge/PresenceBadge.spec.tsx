/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { transitionsOf } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { PresenceBadge } from './PresenceBadge'

describe('PresenceBadge', () => {
  it.each(['online', 'away'] as const)('draws a hidden dot when %s', state => {
    renderWithTheme(
      <PresenceBadge state={state} size={32}>
        <span>A</span>
      </PresenceBadge>
    )
    const dot = screen.getByTestId('presence-dot')
    expect(dot.getAttribute('data-state')).toBe(state)
    expect(dot.getAttribute('aria-hidden')).toBe('true')
  })

  // Do not disturb: the moon in place of the coloured dot (Clément, 2026-12-04)
  it('draws a hidden moon, with the state dnd, when the person does not want to be disturbed', () => {
    renderWithTheme(
      <PresenceBadge state="dnd" size={32}>
        <span>A</span>
      </PresenceBadge>
    )
    const moon = screen.getByTestId('presence-dot')
    expect(moon.getAttribute('data-state')).toBe('dnd')
    expect(moon.getAttribute('aria-hidden')).toBe('true')
    // A moon is a drawing, not a coloured disc
    expect(moon.querySelector('svg')).not.toBeNull()
  })

  it.each(['offline', null] as const)('draws no dot when %s', state => {
    renderWithTheme(
      <PresenceBadge state={state} size={32}>
        <span>A</span>
      </PresenceBadge>
    )
    expect(screen.queryByTestId('presence-dot')).toBeNull()
    expect(screen.getByText('A')).not.toBeNull()
  })
})

describe('PresenceBadge, its change of colour', () => {
  it('fades the dot on a curve of the app, in under 300 ms', () => {
    renderWithTheme(
      <PresenceBadge state="online" size={32}>
        <span>A</span>
      </PresenceBadge>
    )

    const fade = transitionsOf(screen.getByTestId('presence-dot')).find(
      ({ property }) => property === 'background-color'
    )

    expect(fade?.ms).toBeGreaterThan(0)
    expect(fade?.ms).toBeLessThan(300)
    expect(fade?.easing).toBe(EASE_OUT)
  })
})
