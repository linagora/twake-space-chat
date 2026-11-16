/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Stack } from './Stack'

/** The CSS emitted for the element: jsdom resolves no padding longhand. */
function emittedCss(element: HTMLElement): string {
  const own = [...element.classList].filter(name => name.startsWith('css-'))
  return [...document.querySelectorAll('style')]
    .flatMap(sheet => [...(sheet.sheet?.cssRules ?? [])])
    .filter(rule => own.some(name => rule.cssText.includes(`.${name}`)))
    .map(rule => rule.cssText)
    .join('\n')
}

describe('Stack', () => {
  it('takes its bottom padding from paddingBottom, over paddingY', () => {
    renderWithTheme(
      <Stack data-testid="stack" paddingY={1} paddingBottom={4}>
        <p>Body</p>
      </Stack>
    )

    const css = emittedCss(screen.getByTestId('stack'))
    // The top follows paddingY (1 unit); the bottom is 4 units, set last
    expect(css).toMatch(/padding-top:\s*var\(--twake-spacing\)/)
    expect(css).toMatch(/padding-bottom:\s*calc\(4 \*/)
    expect(css).not.toMatch(/padding-bottom:\s*var\(--twake-spacing\)/)
  })
})
