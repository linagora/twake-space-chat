/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { type ReactionChip, ReactionChips } from './ReactionChips'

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

  it('offers no « … » when every chip is one person, whose face is shown', () => {
    renderWithTheme(
      <ReactionChips
        reactions={['❤️', '👍'].map(key => ({
          key,
          count: 1,
          isOwn: false,
          label: key,
          names: ['Alice'],
          avatars: faces(1)
        }))}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )
    expect(screen.queryByTestId('reactions-more')).toBeNull()
  })

  it('offers « … » as soon as one of the emojis has several people', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          {
            key: '❤️',
            count: 2,
            isOwn: false,
            label: '❤️',
            names: ['Alice', 'Bob']
          },
          {
            key: '👍',
            count: 1,
            isOwn: false,
            label: '👍',
            names: ['Carol'],
            avatars: faces(1)
          }
        ]}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Who reacted' }))
    expect(screen.getByTestId('reactions-who').textContent).toBe(
      '❤️Alice, Bob👍Carol'
    )
  })

  it('shows an own reaction as a translucent tint, not a solid filled chip', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[{ key: '👍', count: 1, isOwn: true, label: '👍' }]}
        onToggle={jest.fn()}
      />
    )
    const chip = screen.getByTestId('reaction')
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    expect(chip.classList.contains('MuiChip-filled')).toBe(false)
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

// Emil skills audit (break-ui, report E #13, #19), asked by Clément,
// 2026-11-09: 500 different reactions under one message fold into « +N »
// instead of a wall of chips; a count reads with the separators of the
// language (D632). The cap of 12 chips is the recommendation of the report.
describe('ReactionChips, a message with very many reactions', () => {
  const manyKeys = (count: number): ReactionChip[] =>
    Array.from({ length: count }, (_, index) => ({
      key: `k${String(index)}`,
      count: 1,
      isOwn: false,
      label: `k${String(index)}`,
      names: [`Person ${String(index)}`]
    }))

  it('shows a few chips and counts the others in « +N »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(500)}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )

    const shown = screen.getAllByTestId('reaction')
    expect(shown.length).toBeLessThanOrEqual(12)
    // Its words for a screen reader are its own choice; « +N » is what shows
    expect(screen.getByText(`+${String(500 - shown.length)}`)).toBeTruthy()
  })

  it('opens every reaction from « +N »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(500)}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )
    const shown = screen.getAllByTestId('reaction').length

    fireEvent.click(screen.getByText(`+${String(500 - shown)}`))
    const list = screen.getByTestId('reactions-who')
    expect(list.textContent).toContain('Person 0')
    expect(list.textContent).toContain('Person 499')
  })

  it('keeps 12 different reactions as 12 chips, no « +N »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(12)}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )

    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.queryByText(/^\+\d+$/)).toBeNull()
  })

  it('shows 12 chips and « +1 » for 13 different reactions, « +1 » in place of « … »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(13)}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )

    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.getByText('+1')).toBeTruthy()
    expect(screen.queryByText('…')).toBeNull()
    // The 13th is not lost: « +1 » lists it, and says it is open
    const more = screen.getByRole('button', { name: 'Who reacted' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(more.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('reactions-who').textContent).toContain(
      'Person 12'
    )
  })

  it('counts the reactions left out even where no « … » is offered', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={jest.fn()} />
    )

    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.getByText('+1')).toBeTruthy()
  })

  it('keeps every chip of a message with few reactions, no « +N »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(3)}
        onToggle={jest.fn()}
        moreLabel="Who reacted"
      />
    )

    expect(screen.getAllByTestId('reaction')).toHaveLength(3)
    expect(screen.queryByText(/^\+\d+$/)).toBeNull()
  })

  it('reads a large count with the separators of the language', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[{ key: '👍', count: 1284, isOwn: false, label: '👍' }]}
        onToggle={jest.fn()}
      />
    )

    expect(screen.getByTestId('reaction').textContent).toBe('👍 1,284')
  })
})
