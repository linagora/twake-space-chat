/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ReactionChips } from './ReactionChips'

const faces = (count: number): ReactElement[] =>
  Array.from({ length: count }, (_, index) => (
    <span key={index} data-testid="face" />
  ))

describe('ReactionChips', () => {
  it('shows the faces of who reacted while they are few, the count beyond', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          { key: '❤️', count: 2, isOwn: false, label: '❤️', avatars: faces(2) },
          { key: '👍', count: 4, isOwn: true, label: '👍', avatars: faces(4) }
        ]}
        onToggle={jest.fn()}
      />
    )

    const [few, many] = screen.getAllByTestId('reaction')
    expect(few?.querySelectorAll('[data-testid="face"]')).toHaveLength(2)
    expect(few?.textContent).toBe('❤️')
    expect(many?.querySelectorAll('[data-testid="face"]')).toHaveLength(0)
    expect(many?.textContent).toBe('👍 4')
  })
})
