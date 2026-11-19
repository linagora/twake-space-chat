/** @jest-environment jsdom */
// Reactions as Messenger: one pill, the emojis side by side, one total.
// Hovering the pill names who reacted (all up to 6, else 5 and « +N »).
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ReactionChips, type ReactionChip } from './ReactionChips'

const chip = (
  key: string,
  overrides: Partial<ReactionChip> = {}
): ReactionChip => ({
  key,
  count: 1,
  isOwn: false,
  label: `React with ${key}`,
  ...overrides
})

/** The text of an element without its spaces: « 🎉 1 » or « 🎉1 », one layout. */
const flat = (element: HTMLElement): string =>
  element.textContent.replace(/\s/g, '')

const people = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `Person${String(index + 1)}`)

const hoverPill = async (): Promise<HTMLElement> => {
  fireEvent.mouseOver(screen.getByTestId('reactions'))
  return screen.findByRole('tooltip')
}

describe('ReactionChips', () => {
  it('draws nothing without reactions', () => {
    renderWithTheme(<ReactionChips reactions={[]} onToggle={jest.fn()} />)
    expect(screen.queryByTestId('reactions')).toBeNull()
  })

  it('shows one pill with the emojis side by side and the sum of the people', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️')]}
        onToggle={jest.fn()}
      />
    )

    expect(screen.getAllByTestId('reactions')).toHaveLength(1)
    const pill = screen.getByTestId('reactions')
    expect(
      within(pill)
        .getAllByTestId('reaction')
        .map(button => button.textContent)
    ).toEqual(['😲', '❤️'])
    expect(flat(pill)).toBe('😲❤️2')
  })

  it('adds up the counts of every emoji in the single total', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3 }), chip('🎉', { count: 2 })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('👍🎉5')
  })

  it('shows one emoji and « 1 » for one person', () => {
    renderWithTheme(
      <ReactionChips reactions={[chip('🎉')]} onToggle={jest.fn()} />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('🎉1')
  })

  it('draws no avatar and no « … » button', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️', { count: 2 })]}
        onToggle={jest.fn()}
      />
    )
    expect(screen.queryByTestId('reaction-avatars')).toBeNull()
    expect(screen.queryByTestId('reactions-more')).toBeNull()
  })

  it('toggles the emoji that is clicked, and says which is the own one', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️', { isOwn: true })]}
        onToggle={onToggle}
      />
    )

    const own = screen.getByRole('button', { name: 'React with ❤️' })
    expect(own.getAttribute('aria-pressed')).toBe('true')
    expect(
      screen
        .getByRole('button', { name: 'React with 😲' })
        .getAttribute('aria-pressed')
    ).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: 'React with 😲' }))
    expect(onToggle).toHaveBeenCalledWith('😲')
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('names, on hover, everyone once, though two emojis came from the same person', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', { count: 2, names: ['Alice', 'Bob'] }),
          chip('❤️', { count: 2, names: ['Bob', 'Carol'] })
        ]}
        onToggle={jest.fn()}
      />
    )

    const tip = await hoverPill()
    for (const name of ['Alice', 'Bob', 'Carol'])
      expect(tip.textContent).toContain(name)
    expect(tip.textContent.match(/Bob/g)).toHaveLength(1)
    expect(tip.textContent).not.toContain('+')
  })

  it('names all six people when there are six', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 6, names: people(6) })]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hoverPill()
    for (const name of people(6)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('+')
  })

  it('names the first five and « +N » for the rest beyond six people', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', { count: 5, names: people(5) }),
          chip('🎉', { count: 3, names: ['Person6', 'Person7', 'Person8'] })
        ]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hoverPill()
    for (const name of people(5)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('Person6')
    expect(tip.textContent).toContain('+3')
  })
})
