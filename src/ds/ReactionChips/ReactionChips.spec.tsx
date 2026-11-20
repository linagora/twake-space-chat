/** @jest-environment jsdom */
// Reactions as Messenger: one pill, the emojis side by side, one total
// from two people up; the whole pill is tinted when one emoji is the user's.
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

  it('shows the emoji alone, no « 1 », when one person reacted', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('💜', { reactors: [who('@bob:t', 'Bob')] })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('💜')
  })

  it('shows the emoji alone when its count is 1 and the people are not known', () => {
    renderWithTheme(
      <ReactionChips reactions={[chip('🎉')]} onToggle={jest.fn()} />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('🎉')
  })

  it('shows the count from two people', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('💜', {
            count: 2,
            reactors: [who('@alice:t', 'Alice'), who('@bob:t', 'Bob')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('💜2')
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

  it('counts people, not reactions: one person with two emojis shows no count', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', { reactors: [who('@bob:t', 'Bob')] }),
          chip('❤️', { reactors: [who('@bob:t', 'Bob')] })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(screen.getByTestId('reactions'))).toBe('😲❤️')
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

// Clément, 2026-11-19: « c'est l'ensemble de la bulle de réaction qui doit
// être cliquable, pas que l'emoji ». One emoji: the whole pill toggles it.
// Several: each emoji is its own target, the count and « +N » toggle nothing.
describe('ReactionChips, the whole pill of one emoji is the target', () => {
  const renderOne = (
    overrides: Partial<ReactionChip> = {}
  ): { onToggle: jest.Mock; pill: HTMLElement } => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3, ...overrides })]}
        onToggle={onToggle}
      />
    )
    return { onToggle, pill: screen.getByTestId('reactions') }
  }

  it('toggles the emoji when its count is clicked', () => {
    const { onToggle, pill } = renderOne()
    fireEvent.click(within(pill).getByText('3'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('👍')
  })

  it('toggles the emoji when the pill itself, its padding, is clicked', () => {
    const { onToggle, pill } = renderOne()
    fireEvent.click(pill)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('👍')
  })

  it('toggles a lone emoji without a count when the pill is clicked', () => {
    const { onToggle, pill } = renderOne({ count: 1 })
    fireEvent.click(pill)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('👍')
  })

  it('toggles once, never twice, when the emoji is clicked', () => {
    const { onToggle } = renderOne()
    fireEvent.click(screen.getByText('👍'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith('👍')
  })

  it('stays one button, named by the reaction, that says whether it is the own one', () => {
    const { pill } = renderOne({ isOwn: true })
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    const [button] = buttons
    expect(button).toBe(screen.getByRole('button', { name: 'React with 👍' }))
    expect(button?.getAttribute('aria-pressed')).toBe('true')
    // No button in a button, and the pill around it is no second control
    expect(button?.querySelector('button, [role="button"]')).toBeNull()
    expect(pill.querySelectorAll('button, [role="button"]')).toHaveLength(
      pill.matches('button, [role="button"]') ? 0 : 1
    )
  })

  it('toggles once from the keyboard: Enter or Space on the focused button', () => {
    const { onToggle } = renderOne()
    const button = screen.getByRole('button', { name: 'React with 👍' })
    button.focus()
    expect(document.activeElement).toBe(button)
    // What the browser sends for Enter on a button: the key, then one click
    fireEvent.keyDown(button, { key: 'Enter' })
    fireEvent.click(button)
    fireEvent.keyUp(button, { key: 'Enter' })
    expect(onToggle).toHaveBeenCalledTimes(1)
    // And for Space: the click comes when the key is released
    fireEvent.keyDown(button, { key: ' ' })
    fireEvent.keyUp(button, { key: ' ' })
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledTimes(2)
    expect(onToggle).toHaveBeenLastCalledWith('👍')
  })

  it('still names the people on hover', async () => {
    renderOne({
      count: 2,
      reactors: [who('@alice:t', 'Alice'), who('@bob:t', 'Bob')]
    })
    const tip = await hoverPill()
    expect(tip.textContent).toContain('Alice')
    expect(tip.textContent).toContain('Bob')
  })
})

describe('ReactionChips, a pill of several emojis', () => {
  it('toggles each emoji by its own click, once', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { count: 2 }), chip('❤️')]}
        onToggle={onToggle}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'React with ❤️' }))
    expect(onToggle.mock.calls).toEqual([['❤️']])
    fireEvent.click(screen.getByRole('button', { name: 'React with 😲' }))
    expect(onToggle.mock.calls).toEqual([['❤️'], ['😲']])
  })

  it('toggles nothing when the count or the pill itself is clicked: which emoji?', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { count: 2 }), chip('❤️')]}
        onToggle={onToggle}
      />
    )
    const pill = screen.getByTestId('reactions')
    fireEvent.click(within(pill).getByText('3'))
    fireEvent.click(pill)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('toggles nothing when « +N » is clicked', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={Array.from({ length: 13 }, (_, index) =>
          chip(`k${String(index)}`)
        )}
        onToggle={onToggle}
      />
    )
    fireEvent.click(screen.getByText('+1'))
    expect(onToggle).not.toHaveBeenCalled()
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

  it('keeps « +N » and shows no count when one person gave every emoji', () => {
    renderWithTheme(
      <ReactionChips
        reactions={manyKeys(13).map(reaction => ({
          ...reaction,
          reactors: [who('@bob:t', 'Bob')]
        }))}
        onToggle={jest.fn()}
      />
    )
    expect(screen.getAllByTestId('reaction')).toHaveLength(12)
    expect(screen.getByTestId('reactions').textContent).toMatch(/\+1$/)
  })
})

// The pill sits over the bubble: when one emoji is the user's own, the whole
// pill is light blue (the primary tint, opaque), not the emoji alone.
describe('ReactionChips, the tint of an own reaction', () => {
  /** What paints the background of an element. */
  const paint = (element: HTMLElement): string => {
    const style = getComputedStyle(element)
    return `${style.backgroundColor} ${style.backgroundImage}`.trim()
  }

  const renderPill = (reactions: ReactionChip[]): HTMLElement => {
    const { container } = renderWithTheme(
      <ReactionChips reactions={reactions} onToggle={jest.fn()} />
    )
    return within(container).getByTestId('reactions')
  }

  it('keeps the paper background when no emoji is the own one', () => {
    const pill = renderPill([chip('😲'), chip('❤️')])
    expect(paint(pill)).toMatch(/background-paper\)$/)
    expect(paint(pill)).not.toContain('primary')
  })

  it('tints the whole pill with the primary colour when one emoji is the own one', () => {
    const plain = paint(renderPill([chip('😲'), chip('❤️')]))
    const own = paint(renderPill([chip('😲'), chip('❤️', { isOwn: true })]))
    expect(own).not.toBe(plain)
    expect(own).toContain('primary')
  })

  it('keeps the tinted pill opaque: it sits over the bubble', () => {
    const pill = renderPill([chip('❤️', { isOwn: true })])
    // A see-through colour alone would let the bubble show: the tint is
    // mixed with, or laid over, an opaque colour
    expect(getComputedStyle(pill).backgroundColor).not.toMatch(
      /transparent|\/\s*0?\.\d|rgba\([^)]*,\s*0?\.\d+\s*\)/
    )
    expect(getComputedStyle(pill).backgroundColor).not.toBe('')
    expect(paint(pill)).toContain('primary')
  })

  it('gives the own emoji no tint of its own: it looks like the others', () => {
    const pill = renderPill([chip('😲'), chip('❤️', { isOwn: true })])
    const [other, own] = within(pill).getAllByTestId('reaction')
    expect(own?.getAttribute('aria-pressed')).toBe('true')
    expect(other?.getAttribute('aria-pressed')).toBe('false')
    expect(own && paint(own)).toBe(other && paint(other))
  })

  it('tints the pill when the own emoji is among those folded into « +N »', () => {
    const keys = Array.from({ length: 13 }, (_, index) =>
      chip(`k${String(index)}`)
    )
    const plain = paint(renderPill(keys))
    const own = paint(
      renderPill(
        keys.map((reaction, index) =>
          index === 12 ? { ...reaction, isOwn: true } : reaction
        )
      )
    )
    expect(own).not.toBe(plain)
    expect(own).toContain('primary')
  })

  // On an own bubble the tint alone barely shows: the pill with an own emoji
  // also takes a border of the primary colour (Clément, 2026-11-19).
  // jsdom computes no border colour from a `var()`: the colour is read from
  // the rules of the page that apply to the pill, the last one winning.
  const border = (element: HTMLElement): string => {
    const classes = [...element.classList]
    return (
      [...document.styleSheets]
        .flatMap(sheet => [...sheet.cssRules])
        .filter(
          (rule): rule is CSSStyleRule =>
            rule instanceof CSSStyleRule &&
            classes.some(name => rule.selectorText === `.${name}`)
        )
        .map(
          rule =>
            rule.style.getPropertyValue('border-color') ||
            rule.style.getPropertyValue('border-top-color')
        )
        .filter(colour => colour !== '')
        .at(-1) ?? ''
    )
  }

  it('keeps the divider border when no emoji is the own one', () => {
    const pill = renderPill([chip('😲'), chip('❤️')])
    expect(border(pill)).toMatch(/palette-divider\)$/)
  })

  it('borders the pill with the primary colour when one emoji is the own one', () => {
    const plain = border(renderPill([chip('😲'), chip('❤️')]))
    const own = border(renderPill([chip('😲'), chip('❤️', { isOwn: true })]))
    expect(own).not.toBe(plain)
    expect(own).toMatch(/palette-primary-main\)$/)
  })

  it('borders the pill with the primary colour when the own emoji is among those folded into « +N »', () => {
    const keys = Array.from({ length: 13 }, (_, index) =>
      chip(`k${String(index)}`)
    )
    const plain = border(renderPill(keys))
    const own = border(
      renderPill(
        keys.map((reaction, index) =>
          index === 12 ? { ...reaction, isOwn: true } : reaction
        )
      )
    )
    expect(own).not.toBe(plain)
    expect(own).toMatch(/palette-primary-main\)$/)
  })
})
