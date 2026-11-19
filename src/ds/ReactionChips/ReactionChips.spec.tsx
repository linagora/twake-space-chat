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

const who = (id: string, name = id): { id: string; name: string } => ({
  id,
  name
})

const people = (count: number): { id: string; name: string }[] =>
  Array.from({ length: count }, (_, index) =>
    who(`@p${String(index + 1)}:t`, `Person${String(index + 1)}`)
  )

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

  it('counts people, not reactions: one person with two emojis is 1', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', { reactors: [who('@bob:t', 'Bob')] }),
          chip('❤️', { reactors: [who('@bob:t', 'Bob')] })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('😲❤️1')
  })

  it('counts each distinct person once across all the emojis', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', {
            count: 2,
            reactors: [who('@alice:t', 'Alice'), who('@bob:t', 'Bob')]
          }),
          chip('❤️', {
            count: 2,
            reactors: [who('@bob:t', 'Bob'), who('@carol:t', 'Carol')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('😲❤️3')
  })

  it('names, on hover, everyone once, though two emojis came from the same person', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', {
            count: 2,
            reactors: [who('@alice:t', 'Alice'), who('@bob:t', 'Bob')]
          }),
          chip('❤️', {
            count: 2,
            reactors: [who('@bob:t', 'Bob'), who('@carol:t', 'Carol')]
          })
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

  it('names two people of the same name when their ids differ', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', {
            count: 2,
            reactors: [who('@p1:a', 'Pierre'), who('@p2:b', 'Pierre')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('👍2')
    const tip = await hoverPill()
    expect(tip.textContent.match(/Pierre/g)).toHaveLength(2)
  })

  it('falls back on the sum of the counts when the people are not known', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3 }), chip('🎉', { count: 2 })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('👍🎉5')
  })

  it('names all six people when there are six', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 6, reactors: people(6) })]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hoverPill()
    for (const { name } of people(6)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('+')
  })

  it('names the first five and « +N » for the rest beyond six people', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', { count: 5, reactors: people(5) }),
          chip('🎉', { count: 3, reactors: people(8).slice(5) })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('👍🎉8')
    const tip = await hoverPill()
    for (const { name } of people(5)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('Person6')
    expect(tip.textContent).toContain('+3')
  })

  it('reads the total with the separators of the language', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 1284 })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('👍1,284')
  })

  // The name of an emoji button stays its aria-label; the tooltip describes
  // the pill, it never names it (describeChild): no aria-labelledby on a div
  // without a role.
  it('keeps the name of each emoji button and puts no aria-labelledby on the pill', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { reactors: [who('@a:t', 'Alice')] })]}
        onToggle={jest.fn()}
      />
    )
    await hoverPill()
    const pill = screen.getByTestId('reactions')
    expect(pill.hasAttribute('aria-labelledby')).toBe(false)
    expect(pill.hasAttribute('aria-label')).toBe(false)
    expect(screen.getByRole('button', { name: 'React with 😲' })).toBeTruthy()
  })
})

// Report E #13, #19 (D632): 500 different reactions fold into « +N » instead
// of a wall of emojis; the cap is 12, N counts the emojis left out.
describe('ReactionChips, a message with very many reactions', () => {
  const manyKeys = (count: number): ReactionChip[] =>
    Array.from({ length: count }, (_, index) =>
      chip(`k${String(index)}`, {
        reactors: [who(`@u${String(index)}:t`, `Person ${String(index)}`)]
      })
    )

  it('shows at most 12 emojis in the pill and counts the others in « +N »', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(500)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.getByText('+488')).toBeTruthy()
    expect(screen.getAllByTestId('reactions')).toHaveLength(1)
  })

  it('keeps 12 different reactions as 12 emojis, no « +N »', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(12)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.queryByText(/^\+\d+$/)).toBeNull()
  })

  it('shows 12 emojis and « +1 » for 13 different reactions', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.getByText('+1')).toBeTruthy()
  })

  it('keeps every emoji of a message with few reactions, no « +N »', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(3)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByTestId('reaction')).toHaveLength(3)
    expect(screen.queryByText(/^\+\d+$/)).toBeNull()
  })

  it('reads « +N » with the separators of the language', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(1500)} onToggle={jest.fn()} />
    )
    expect(screen.getByText('+1,488')).toBeTruthy()
  })

  it('counts the people of the hidden emojis in the total too', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={jest.fn()} />
    )
    expect(screen.getByTestId('reactions').textContent).toMatch(/13$/)
  })
})
