/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { emittedCss } from '@/test/emittedCss'
import { renderWithTheme } from '@/test/renderWithTheme'

import { Stack } from './Stack'

describe('Stack', () => {
  it('takes its bottom padding from paddingBottom, over paddingY', () => {
    renderWithTheme(
      <Stack data-testid="stack" paddingY={1} paddingBottom={4}>
        <p>Body</p>
      </Stack>
    )

    const css = emittedCss(screen.getByTestId('stack'))
    expect(css).toMatch(/padding-top:\s*var\(--twake-spacing\)/)
    expect(css).toMatch(/padding-bottom:\s*calc\(4 \*/)
    expect(css).not.toMatch(/padding-bottom:\s*var\(--twake-spacing\)/)
  })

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
