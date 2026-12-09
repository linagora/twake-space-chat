/** @jest-environment jsdom */
// Figma « left alignment » (Clément, 2026-12-09), flat rows (« All on the
// left ») only. The bubbles keep the rule of 2026-11-23 (the number only from
// two people).
// Surface this spec asks of `ReactionChips`: `isFlat` (the flat row), and
// `onAdd(anchor)` with `addLabel` (the « add reaction » button, shown after
// the pills in a flat row when the message has reactions).
// 2. a flat pill always shows its number, even for one person (« 😊 1 »);
// 3. an « add reaction » button stands right after the pills.
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ReactionChips, type ReactionChip } from './ReactionChips'

const chip = (key: string, count = 1): ReactionChip => ({
  key,
  count,
  isOwn: false,
  label: `React with ${key}`
})
const text = (element: HTMLElement): string =>
  element.textContent.replace(/\s/g, '')
const pill = (key: string): HTMLElement =>
  screen.getByRole('button', { name: `React with ${key}` })
const add = (): HTMLElement =>
  screen.getByRole('button', { name: 'Add a reaction' })

describe('ReactionChips in a flat row', () => {
  it('shows the number of a reaction given by one person: « 😊 1 »', () => {
    renderWithTheme(
      <ReactionChips isFlat reactions={[chip('😊')]} onToggle={jest.fn()} />
    )
    expect(text(pill('😊'))).toBe('😊1')
  })

  it('shows the number of a reaction given by several people', () => {
    renderWithTheme(
      <ReactionChips isFlat reactions={[chip('👍', 3)]} onToggle={jest.fn()} />
    )
    expect(text(pill('👍'))).toBe('👍3')
  })

  it('still toggles the reaction from its pill', () => {
    const onToggle = jest.fn()
    renderWithTheme(
      <ReactionChips isFlat reactions={[chip('😊')]} onToggle={onToggle} />
    )
    fireEvent.click(pill('😊'))
    expect(onToggle).toHaveBeenCalledWith('😊')
  })

  it('stands an « add reaction » button right after the pills', () => {
    renderWithTheme(
      <ReactionChips
        isFlat
        reactions={[chip('😊'), chip('🎉')]}
        onToggle={jest.fn()}
        onAdd={jest.fn()}
        addLabel="Add a reaction"
      />
    )
    const last = pill('🎉')
    expect(
      Boolean(
        last.compareDocumentPosition(add()) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    // Beside the pills, in their row
    expect(add().closest('[data-testid="reactions"]')).toBe(
      last.closest('[data-testid="reactions"]')
    )
  })

  it('hands the button to onAdd when pressed', () => {
    const onAdd = jest.fn()
    renderWithTheme(
      <ReactionChips
        isFlat
        reactions={[chip('😊')]}
        onToggle={jest.fn()}
        onAdd={onAdd}
        addLabel="Add a reaction"
      />
    )
    fireEvent.click(add())
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd).toHaveBeenCalledWith(add())
  })

  it('shows no button when there is no reaction', () => {
    renderWithTheme(
      <ReactionChips
        isFlat
        reactions={[]}
        onToggle={jest.fn()}
        onAdd={jest.fn()}
        addLabel="Add a reaction"
      />
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('ReactionChips in a bubble (guard)', () => {
  it('shows the emoji alone for one person, as before', () => {
    renderWithTheme(
      <ReactionChips reactions={[chip('😊')]} onToggle={jest.fn()} />
    )
    expect(text(pill('😊'))).toBe('😊')
  })

  it('draws no « add reaction » button, even given one', () => {
    renderWithTheme(
      <ReactionChips
        reactions={[chip('😊')]}
        onToggle={jest.fn()}
        onAdd={jest.fn()}
        addLabel="Add a reaction"
      />
    )
    expect(screen.queryByRole('button', { name: 'Add a reaction' })).toBeNull()
  })
})
