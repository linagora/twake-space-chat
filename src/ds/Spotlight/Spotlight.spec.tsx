/** @jest-environment jsdom */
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
    const backdrop = document.querySelector('.MuiBackdrop-root')
    expect(longestFadeOrMove([...card, backdrop])).toBe(0)
  })
})
