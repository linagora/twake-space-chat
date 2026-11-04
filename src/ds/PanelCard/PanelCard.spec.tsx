/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PanelSurface } from './PanelCard'

describe('PanelSurface', () => {
  it('cuts rows that fill it, edge to edge, by its corners', () => {
    renderWithTheme(
      <PanelSurface isEdgeToEdge data-testid="card">
        row
      </PanelSurface>
    )

    const style = getComputedStyle(screen.getByTestId('card'))
    expect(style.overflow).toBe('hidden')
    expect(style.paddingLeft).toBe('0px')
    expect(style.paddingRight).toBe('0px')
    expect(style.paddingBottom).toBe('0px')
  })
})
