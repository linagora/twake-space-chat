/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MeetingFormSkeleton } from './MeetingFormSkeleton'

// Clément, 2026-12-14: « it should be a skeleton on everything, not just that
// small part »: grey shapes for the whole form, none of its words or icons.
describe.each([
  ['on a desktop screen', false],
  ['on a phone', true]
])('the skeleton of the meeting form %s', (_screen, isMobile) => {
  const draw = (): HTMLElement => {
    renderWithTheme(
      <MeetingFormSkeleton isMobile={isMobile} data-testid="skeleton" />
    )
    return screen.getByTestId('skeleton')
  }

  it('writes no text at all', () => {
    expect(draw().textContent.trim()).toBe('')
  })

  it('draws no icon, picture or control', () => {
    const skeleton = draw()
    expect(
      skeleton.querySelectorAll(
        'svg, img, button, input, textarea, select, a, [role="button"]'
      )
    ).toHaveLength(0)
  })

  it('is made of grey shapes', () => {
    expect(draw().querySelector('.MuiSkeleton-root')).not.toBeNull()
  })

  it('is hidden from assistive technologies', () => {
    const skeleton = draw()
    expect(skeleton.getAttribute('aria-hidden')).toBe('true')
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
