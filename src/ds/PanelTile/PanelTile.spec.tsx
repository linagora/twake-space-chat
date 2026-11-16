/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PanelTile } from './PanelTile'

// UI bench 2026-11-16, group info at 360 px: the « Rechercher » tile read
// « Recher- / cher ». A label of a button is one line, never hyphenated nor cut
// (design rule of 2026-10-27, « Twake Settings » of #771): the tile makes
// room (padding, gap) or the text is shorter, the label does not break.
// What jsdom can say is the style of the label; the width is the e2e's
// (`ui-bench-findings.e2e.ts`).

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
