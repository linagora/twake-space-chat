/** @jest-environment jsdom */
// Clément, 2026-11-23 (reverses the one pill of D738 / D746): each emoji is
// its own small pill, a button. Its number shows only when more than one
// person gave that emoji (« 👍 2 »; one person: « 👍 »), never a total across
// emojis. A pill the user gave is tinted and pressed; a click anywhere on it
// toggles that emoji. Hovering a pill names who gave that emoji. Past 12
// emojis, « +N » counts the others (D632).
import { fireEvent, screen, within } from '@testing-library/react'

import { declaredWhile } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ReactionChips, type ReactionChip } from './ReactionChips'

const who = (id: string, name = id): { id: string; name: string } => ({
  id,
  name
})

const people = (count: number): { id: string; name: string }[] =>
  Array.from({ length: count }, (_, index) =>
    who(`@p${String(index + 1)}:t`, `Person${String(index + 1)}`)
  )

/** A reaction given by these people (one unnamed person by default). */
const chip = (
  key: string,
  overrides: Partial<ReactionChip> = {}
): ReactionChip => ({
  key,
  count: overrides.reactors?.length ?? 1,
  isOwn: false,
  label: `React with ${key}`,
  ...overrides
})

/** The text of an element without its spaces: « 👍 2 » or « 👍2 », one layout. */
const flat = (element: HTMLElement): string =>
  element.textContent.replace(/\s/g, '')

/** The pill of one emoji: the button named after it. */
const pill = (key: string): HTMLElement =>
  screen.getByRole('button', { name: `React with ${key}` })

const hover = async (element: HTMLElement): Promise<HTMLElement> => {
  fireEvent.mouseOver(element)
  return screen.findByRole('tooltip')
}

describe('ReactionChips, one pill per emoji', () => {
  it('draws nothing without reactions', () => {
    renderWithTheme(<ReactionChips reactions={[]} onToggle={jest.fn()} />)
    expect(screen.queryByTestId('reactions')).toBeNull()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('draws each emoji as its own pill, in the order given', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️'), chip('🎉')]}
        onToggle={jest.fn()}
      />
    )
    const pills = screen.getAllByRole('button')
    expect(pills.map(flat)).toEqual(['😲', '❤️', '🎉'])
  })

  it('shows the emoji alone when one person gave it', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('💜', { reactors: [who('@bob:t', 'Bob')] })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('💜'))).toBe('💜')
  })

  it('shows the number of a pill when more than one person gave that emoji', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', {
            reactors: [who('@alice:t', 'Alice'), who('@bob:t', 'Bob')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('👍'))).toBe('👍2')
  })

  it('adds no total across emojis: 💜 from one person and 💪 from another show « 💜 » and « 💪 », no « 2 »', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('💜', { reactors: [who('@a:t', 'A')] }),
          chip('💪', { reactors: [who('@b:t', 'B')] })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('💜'))).toBe('💜')
    expect(flat(pill('💪'))).toBe('💪')
    expect(flat(screen.getByTestId('reactions'))).toBe('💜💪')
  })

  it('gives each pill its own number: 👍 by three, 🎉 by two, 😮 by one', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', { reactors: people(3) }),
          chip('🎉', { reactors: people(2) }),
          chip('😮', { reactors: people(1) })
        ]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('👍'))).toBe('👍3')
    expect(flat(pill('🎉'))).toBe('🎉2')
    expect(flat(pill('😮'))).toBe('😮')
    expect(flat(screen.getByTestId('reactions'))).toBe('👍3🎉2😮')
  })

  it('uses the count when the people are not known', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3 }), chip('🎉', { count: 1 })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('👍'))).toBe('👍3')
    expect(flat(pill('🎉'))).toBe('🎉')
  })

  it('reads the number of a pill with the separators of the language', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 1284 })]}
        onToggle={jest.fn()}
      />
    )
    expect(flat(pill('👍'))).toBe('👍1,284')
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
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })
})

describe('ReactionChips, the pill the user gave', () => {
  it('is pressed, the others are not', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️', { isOwn: true })]}
        onToggle={jest.fn()}
      />
    )
    expect(pill('❤️').getAttribute('aria-pressed')).toBe('true')
    expect(pill('😲').getAttribute('aria-pressed')).toBe('false')
  })

  /** What paints the background of an element. */
  const paint = (element: HTMLElement): string => {
    const style = getComputedStyle(element)
    return `${style.backgroundColor} ${style.backgroundImage}`.trim()
  }

  it('is tinted with the primary colour, the others keep the paper', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('❤️', { isOwn: true })]}
        onToggle={jest.fn()}
      />
    )
    expect(paint(pill('❤️'))).toContain('primary')
    expect(paint(pill('😲'))).not.toContain('primary')
    expect(paint(pill('😲'))).not.toBe(paint(pill('❤️')))
  })

  it('stays opaque when tinted: it sits over the bubble', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('❤️', { isOwn: true })]}
        onToggle={jest.fn()}
      />
    )
    const background = getComputedStyle(pill('❤️')).backgroundColor
    expect(background).not.toBe('')
    expect(background).not.toMatch(
      /transparent|\/\s*0?\.\d|rgba\([^)]*,\s*0?\.\d+\s*\)/
    )
  })
})

describe('ReactionChips, a click on a pill', () => {
  it('toggles that emoji, once', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { count: 2 }), chip('❤️')]}
        onToggle={onToggle}
      />
    )
    fireEvent.click(pill('❤️'))
    expect(onToggle.mock.calls).toEqual([['❤️']])
    fireEvent.click(pill('😲'))
    expect(onToggle.mock.calls).toEqual([['❤️'], ['😲']])
  })

  it('toggles that emoji when its number is clicked', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { count: 2 }), chip('👍', { count: 3 })]}
        onToggle={onToggle}
      />
    )
    fireEvent.click(within(pill('👍')).getByText('3'))
    expect(onToggle.mock.calls).toEqual([['👍']])
  })

  it('toggles that emoji when the emoji itself is clicked, once, never twice', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲'), chip('👍', { count: 3 })]}
        onToggle={onToggle}
      />
    )
    fireEvent.click(within(pill('👍')).getByText('👍'))
    expect(onToggle.mock.calls).toEqual([['👍']])
  })

  it('is one control: no button inside the pill', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3 }), chip('😲')]}
        onToggle={jest.fn()}
      />
    )
    for (const button of screen.getAllByRole('button'))
      expect(button.querySelector('button, [role="button"]')).toBeNull()
  })

  it('toggles from the keyboard: Enter or Space on the focused pill', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { count: 3 }), chip('😲')]}
        onToggle={onToggle}
      />
    )
    const button = pill('👍')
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
    expect(onToggle.mock.calls).toEqual([['👍'], ['👍']])
  })
})

describe('ReactionChips, hovering a pill', () => {
  it('names who gave that emoji, not those of the other pills', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('😲', { reactors: [who('@alice:t', 'Alice')] }),
          chip('❤️', {
            reactors: [who('@bob:t', 'Bob'), who('@carol:t', 'Carol')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hover(pill('❤️'))
    expect(tip.textContent).toContain('Bob')
    expect(tip.textContent).toContain('Carol')
    expect(tip.textContent).not.toContain('Alice')
  })

  it('names two people of the same name when their ids differ', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[
          chip('👍', {
            reactors: [who('@p1:a', 'Pierre'), who('@p2:b', 'Pierre')]
          })
        ]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hover(pill('👍'))
    expect(tip.textContent.match(/Pierre/g)).toHaveLength(2)
  })

  it('names all six people of a pill when there are six', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { reactors: people(6) })]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hover(pill('👍'))
    for (const { name } of people(6)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('+')
  })

  it('names the first five and « +N » beyond six people on a pill', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('👍', { reactors: people(8) })]}
        onToggle={jest.fn()}
      />
    )
    const tip = await hover(pill('👍'))
    for (const { name } of people(5)) expect(tip.textContent).toContain(name)
    expect(tip.textContent).not.toContain('Person6')
    expect(tip.textContent).toContain('+3')
  })

  // The tooltip describes the pill, it never names it: the name of the
  // button stays its label
  it('keeps the name of the pill its label', async () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😲', { reactors: [who('@a:t', 'Alice')] })]}
        onToggle={jest.fn()}
      />
    )
    await hover(pill('😲'))
    expect(pill('😲')).toBeTruthy()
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

  it('shows at most 12 pills and counts the others in « +N »', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(500)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByRole('button')).toHaveLength(12)
    expect(screen.getByText('+488')).toBeTruthy()
  })

  it('keeps 12 different reactions as 12 pills, no « +N »', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(12)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByRole('button')).toHaveLength(12)
    expect(screen.queryByText(/^\+\d+$/)).toBeNull()
  })

  it('shows 12 pills and « +1 » for 13 different reactions', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={jest.fn()} />
    )
    expect(screen.getAllByRole('button')).toHaveLength(12)
    expect(screen.getByText('+1')).toBeTruthy()
  })

  it('reads « +N » with the separators of the language', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(1500)} onToggle={jest.fn()} />
    )
    expect(screen.getByText('+1,488')).toBeTruthy()
  })

  it('toggles nothing when « +N » is clicked', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={onToggle} />
    )
    fireEvent.click(screen.getByText('+1'))
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('ends on « +N », no total of the people after it', () => {
    renderWithTheme(
      <ReactionChips reactions={manyKeys(13)} onToggle={jest.fn()} />
    )
    expect(screen.getByTestId('reactions').textContent).toMatch(/\+1$/)
  })
})

describe('the press of a pill', () => {
  // The press feedback of the app (`pressable`): sunk to 0.97 while pressed
  const PRESSED = /:active(:not\([^)]*\))?/

  it('sinks a little while it is pressed', () => {
    renderWithTheme(
      <ReactionChips reactions={[chip('👍')]} onToggle={jest.fn()} />
    )

    expect(declaredWhile(pill('👍'), PRESSED, 'transform', false)).toBe(
      'scale(0.97)'
    )
  })

  it('does not sink for a reader who prefers reduced motion', () => {
    renderWithTheme(
      <ReactionChips reactions={[chip('👍')]} onToggle={jest.fn()} />
    )

    // The feedback exists (above) and is off here
    expect(declaredWhile(pill('👍'), PRESSED, 'transform', false)).not.toBe(
      null
    )
    expect(declaredWhile(pill('👍'), PRESSED, 'transform', true)).toMatch(
      /^(none|scale\(1\))$/
    )
  })
})
