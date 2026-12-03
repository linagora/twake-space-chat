/** @jest-environment jsdom */
// The header that slides away and comes back (D34): what slides eases on a
// curve of the app (`src/ds/motion.ts`), never the bare `ease` of CSS.
import { screen } from '@testing-library/react'

import { transitionsOf } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_DRAWER, EASE_OUT } from '../motion'
import { CollapsingHeader } from './CollapsingHeader'

describe('CollapsingHeader, its slide', () => {
  it('slides on a curve of the app, in under 300 ms', () => {
    renderWithTheme(
      <CollapsingHeader collapsed data-testid="header">
        <p>Rooms</p>
      </CollapsingHeader>
    )

    const slide = transitionsOf(screen.getByTestId('header')).find(
      ({ property }) => property === 'transform'
    )

    expect(slide?.ms).toBeGreaterThan(0)
    expect(slide?.ms).toBeLessThan(300)
    expect([EASE_OUT, EASE_DRAWER]).toContain(slide?.easing)
  })
})
