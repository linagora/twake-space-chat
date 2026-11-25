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

  // A column of a row that wraps: from 12rem it takes the free space, and
  // never shrinks under its content (no min-width: 0 as with `grow`), so that
  // what follows goes to the next line instead of overlapping it
  it('takes the free space from its basis, never shrinking under its content', () => {
    renderWithTheme(
      <Stack data-testid="stack" basis="12rem">
        <p>Body</p>
      </Stack>
    )

    const css = emittedCss(screen.getByTestId('stack'))
    expect(css).toMatch(/flex:\s*1 1 12rem/)
    expect(css).not.toMatch(/min-width:\s*0/)
  })

  // A column of a fixed width: it keeps it, whatever room its row has
  it('keeps its width, neither growing nor shrinking', () => {
    renderWithTheme(
      <Stack data-testid="stack" width="14rem">
        <p>Body</p>
      </Stack>
    )

    const css = emittedCss(screen.getByTestId('stack'))
    expect(css).toMatch(/flex:\s*0 0 14rem/)
  })
})
