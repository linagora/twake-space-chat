/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CornerBadge } from './CornerBadge'

describe('CornerBadge', () => {
  it('never stacks its button above what is outside it, such as a sticky header', () => {
    renderWithTheme(
      <CornerBadge icon={<span />} label="Change picture" onClick={jest.fn()}>
        <img alt="" />
      </CornerBadge>
    )

    // The button keeps its own z-index inside the badge: the badge makes its own
    // stacking context, so that z-index cannot escape over a sticky header
    const root = screen.getByRole('button', { name: 'Change picture' })
      .parentElement?.parentElement
    expect(root).toBeTruthy()
    if (root) expect(getComputedStyle(root).isolation).toBe('isolate')
  })
})
