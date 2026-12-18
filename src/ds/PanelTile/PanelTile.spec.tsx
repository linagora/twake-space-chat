/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PanelTile } from './PanelTile'

function labelOf(text: string): CSSStyleDeclaration {
  renderWithTheme(
    <PanelTile icon={null} label={text} onClick={() => undefined} />
  )
  return getComputedStyle(screen.getByText(text))
}

describe('the label of a panel tile', () => {
  it('is not hyphenated', () => {
    expect(labelOf('Rechercher').hyphens).not.toBe('auto')
  })

  it('stays on one line, never broken inside a word', () => {
    const style = labelOf('Rechercher')

    expect(style.whiteSpace).toBe('nowrap')
    expect(style.overflowWrap).not.toBe('anywhere')
  })
})
