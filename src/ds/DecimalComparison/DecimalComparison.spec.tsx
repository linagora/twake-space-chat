/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DecimalComparison } from './DecimalComparison'

describe('DecimalComparison', () => {
  it('shows the three numbers in order, joined by dashes', () => {
    renderWithTheme(<DecimalComparison decimals={[8895, 8711, 4845]} />)

    expect(screen.getByTestId('verification-decimals').textContent).toBe(
      '8895-8711-4845'
    )
  })

  it('keeps the order the client gave, not a sorted one', () => {
    renderWithTheme(<DecimalComparison decimals={[4845, 1000, 9191]} />)

    expect(screen.getByTestId('verification-decimals').textContent).toBe(
      '4845-1000-9191'
    )
  })
})
