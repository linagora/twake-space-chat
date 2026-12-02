/** @jest-environment jsdom */
// The example images of Settings › Personalization, drawn at 0.8 of the size
// of the app (Clément, 2026-12-02).
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { InertPreview } from './InertPreview'

/**
 * The scale an element is drawn at: its zoom times those around it. Read from
 * the style rules: the computed style of jsdom leaves `zoom` out.
 */
function drawnScale(element: Element | null): number {
  if (element === null) return 1
  const own = [...document.styleSheets]
    .flatMap(sheet => [...sheet.cssRules])
    .filter(rule => rule instanceof CSSStyleRule)
    // Before `matches`, which throws on some selectors of the theme
    .filter(rule => rule.style.getPropertyValue('zoom') !== '')
    .findLast(rule => element.matches(rule.selectorText))
    ?.style.getPropertyValue('zoom')
  return Number(own ?? 1) * drawnScale(element.parentElement)
}

it('draws its content 20 % smaller, and nothing around it', () => {
  renderWithTheme(
    <label>
      <span>Compact</span>
      <InertPreview>
        <span>Design team</span>
      </InertPreview>
    </label>
  )

  expect(drawnScale(screen.getByText('Design team'))).toBeCloseTo(0.8)
  expect(drawnScale(screen.getByText('Compact'))).toBe(1)
})

it('stays out of reach of the keyboard, the pointer and screen readers', () => {
  renderWithTheme(
    <InertPreview data-testid="preview">
      <button type="button">Send</button>
    </InertPreview>
  )

  const preview = screen.getByTestId('preview')
  expect(preview.hasAttribute('inert')).toBe(true)
  expect(getComputedStyle(preview).pointerEvents).toBe('none')
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
})
