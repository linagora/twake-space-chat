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
