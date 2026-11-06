/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'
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

  describe('the tooltip of a chip', () => {
    const party = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve']
    const twoChips = (): ReactElement => (
      <ReactionChips
        reactions={[
          {
            key: '🎉',
            count: party.length,
            isOwn: false,
            label: '🎉',
            names: party
          },
          { key: '👍', count: 1, isOwn: false, label: '👍', names: ['Zoe'] }
        ]}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )
    // The theme opens a tooltip after a second of hover
    beforeEach(() => {
      jest.useFakeTimers()
    })
    afterEach(() => {
      jest.useRealTimers()
    })
    const hover = (emoji: string): string => {
      const chip = screen
        .getAllByTestId('reaction')
        .find(element => element.textContent.startsWith(emoji))
      if (chip === undefined) throw new Error(`no chip ${emoji}`)
      fireEvent.mouseOver(chip)
      act(() => {
        jest.advanceTimersByTime(2000)
      })
      return screen.getByRole('tooltip').textContent.replace(/\s+/g, ' ').trim()
    }

    it('names only the people of the hovered emoji', () => {
      renderWithTheme(twoChips())

      const tooltip = hover('👍')
      expect(tooltip).toContain('Zoe')
      for (const name of party) expect(tooltip).not.toContain(name)
    })

    it('starts with the emoji of the hovered chip', () => {
      renderWithTheme(
        <ReactionChips
          reactions={[
            {
              key: '🎉',
              count: 2,
              isOwn: false,
              label: '🎉',
              names: ['Alice', 'Bob']
            }
          ]}
          onToggle={jest.fn()}
        />
      )

      expect(hover('🎉')).toBe('🎉 Alice, Bob')
    })

    it('names three people at most, then counts the others', () => {
      renderWithTheme(twoChips())

      expect(hover('🎉')).toBe('🎉 Alice, Bob, Carol +2')
    })

    it('counts no one beyond when three people reacted', () => {
      renderWithTheme(
        <ReactionChips
          reactions={[
            {
              key: '🎉',
              count: 3,
              isOwn: false,
              label: '🎉',
              names: ['Alice', 'Bob', 'Carol']
            }
          ]}
          onToggle={jest.fn()}
        />
      )

      expect(hover('🎉')).toBe('🎉 Alice, Bob, Carol')
    })

    it('counts the one beyond when four people reacted', () => {
      renderWithTheme(
        <ReactionChips
          reactions={[
            {
              key: '🎉',
              count: 4,
              isOwn: false,
              label: '🎉',
              names: ['Alice', 'Bob', 'Carol', 'Dave']
            }
          ]}
          onToggle={jest.fn()}
        />
      )

      expect(hover('🎉')).toBe('🎉 Alice, Bob, Carol +1')
    })

    it('keeps every name for the screen readers and in « … »', () => {
      renderWithTheme(twoChips())

      const chip = screen
        .getAllByTestId('reaction')
        .find(element => element.textContent.startsWith('🎉'))
      for (const name of party)
        expect(chip?.getAttribute('aria-label')).toContain(name)

      fireEvent.click(screen.getByRole('button', { name: 'Who reacted' }))
      expect(screen.getByTestId('reactions-who').textContent).toBe(
        '🎉Alice, Bob, Carol, Dave, Eve👍Zoe'
      )
    })
  })
})
