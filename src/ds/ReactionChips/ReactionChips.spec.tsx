/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ReactionChips } from './ReactionChips'

const faces = (count: number): ReactElement[] =>
  Array.from({ length: count }, (_, index) => (
    <span key={index} data-testid="face" />
  ))

describe('ReactionChips', () => {
  it('shows the face of who reacted alone, the count beyond', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          { key: '❤️', count: 1, isOwn: false, label: '❤️', avatars: faces(1) },
          { key: '👍', count: 4, isOwn: true, label: '👍', avatars: faces(4) }
        ]}
        onToggle={jest.fn()}
      />
    )

    const [few, many] = screen.getAllByTestId('reaction')
    expect(few?.querySelectorAll('[data-testid="face"]')).toHaveLength(1)
    expect(few?.textContent).toBe('❤️')
    expect(many?.querySelectorAll('[data-testid="face"]')).toHaveLength(0)
    expect(many?.textContent).toBe('👍 4')
  })

  it('offers who reacted once there are several emojis', () => {
    const chips = (count: number): ReactElement => (
      <ReactionChips
        reactions={['❤️', '👍'].slice(0, count).map(key => ({
          key,
          count: 2,
          isOwn: false,
          label: key,
          names: ['Alice', `Bob (${key})`]
        }))}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )
    const { rerender } = renderWithTheme(chips(1))
    expect(screen.queryByTestId('reactions-more')).toBeNull()

    rerender(chips(2))
    fireEvent.click(screen.getByRole('button', { name: 'Who reacted' }))
    expect(screen.getByTestId('reactions-who').textContent).toBe(
      '❤️Alice, Bob (❤️)👍Alice, Bob (👍)'
    )
  })
})
