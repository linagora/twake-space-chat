/** @jest-environment jsdom */
// Spotchat opens from the keyboard (Ctrl+K / ⌘K) many times a day: it is
// there at the next frame, with no fade of its card or of the page behind it
// (Emil skills audit, D633: « Never animate keyboard-initiated actions »).
import { screen } from '@testing-library/react'

import { longestFadeOrMove, withAncestors } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { Spotlight } from './Spotlight'

describe('Spotlight', () => {
  it('shows at once: neither its card nor the page behind it fades in', () => {
    renderWithTheme(
      <Spotlight
        data-testid="quick-switcher"
        label="Spotchat"
        placeholder="Search"
        value=""
        onChange={() => undefined}
        onKeyDown={() => undefined}
        inputRef={null}
        inputProps={{}}
        hints={[]}
        onClose={() => undefined}
      >
        <p>Results</p>
      </Spotlight>
    )

    const card = withAncestors(screen.getByRole('dialog', { name: 'Spotchat' }))
    // The dimmed page behind the card
    const backdrop = document.querySelector('.MuiBackdrop-root')
    expect(longestFadeOrMove([...card, backdrop])).toBe(0)
  })
})
