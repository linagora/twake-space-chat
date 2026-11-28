/** @jest-environment jsdom */
// Issue #1358: every emoji of the picker is a heavy button, mounted at each
// opening. Whatever a cell becomes, what the user does with it stays: a
// button named « Insert 😀 », a click or the keyboard picks it, one tab stop
// for the grid and the arrows inside it, the search filters. And a cell holds
// its glyph alone: thousands of cells, no extra element in each.
import { fireEvent, render, screen, within } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPicker } from './EmojiPicker'

const theme = createTheme({ cssVariables: true })

// 20 smileys: more than two rows of the grid (9 columns)
const SMILEYS = Array.from({ length: 20 }, (_, i) =>
  String.fromCodePoint(0x1f600 + i)
)
const ANIMALS = ['🐶', '🐱', '🐭']

function renderPicker(onPick = jest.fn()): jest.Mock {
  render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <EmojiPicker
          label="Emojis"
          categories={[
            { label: 'Smileys', emojis: SMILEYS },
            { label: 'Animals', emojis: ANIMALS }
          ]}
          labelFor={emoji => `Insert ${emoji}`}
          search={{
            label: 'Search',
            resultsLabel: 'Results',
            emptyLabel: 'Nothing',
            find: query => (query === 'cat' ? ['🐱'] : [])
          }}
          onPick={onPick}
        />
      </ThemeProvider>
    </I18n>
  )
  return onPick
}

const cell = (emoji: string): HTMLElement =>
  screen.getByRole('button', { name: `Insert ${emoji}` })

const at = (index: number): string => {
  const emoji = SMILEYS[index]
  if (emoji === undefined) throw new Error(`no smiley ${String(index)}`)
  return emoji
}

describe('the cells of the emoji picker', () => {
  it('shows every emoji of every group as a button named after it', () => {
    renderPicker()
    const smileys = screen.getByRole('group', { name: 'Smileys' })
    const animals = screen.getByRole('group', { name: 'Animals' })
    expect(within(smileys).getAllByRole('button')).toHaveLength(SMILEYS.length)
    expect(
      within(animals)
        .getAllByRole('button')
        .map(button => button.getAttribute('aria-label'))
    ).toEqual(ANIMALS.map(emoji => `Insert ${emoji}`))
  })

  it('a click on an emoji picks it', () => {
    const onPick = renderPicker()
    fireEvent.click(cell('🐭'))
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('🐭')
  })

  // A native button: Enter and Space pick it, and it never submits the form
  // of the composer around it
  it('a cell is a native button that submits nothing', () => {
    renderPicker()
    const button = cell(at(0))
    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('type')).toBe('button')
  })

  it('shows the glyph of the emoji in its cell', () => {
    renderPicker()
    expect(cell(at(4)).textContent).toBe(at(4))
  })

  it('the grid is one tab stop, on the first emoji', () => {
    renderPicker()
    const tabbable = screen
      .getAllByRole('button')
      .filter(button => button.tabIndex === 0)
    expect(tabbable).toEqual([cell(at(0))])
  })

  it('the tab stop follows the emoji the arrows reach', () => {
    renderPicker()
    fireEvent.keyDown(cell(at(0)), { key: 'ArrowRight' })
    expect(cell(at(1)).tabIndex).toBe(0)
    expect(cell(at(0)).tabIndex).toBe(-1)
  })

  it('↓ goes one row down and ↑ back up, a row being 9 emojis', () => {
    renderPicker()
    fireEvent.keyDown(cell(at(2)), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cell(at(11)))
    fireEvent.keyDown(cell(at(11)), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(cell(at(2)))
  })

  it('← goes back one emoji', () => {
    renderPicker()
    fireEvent.keyDown(cell(at(5)), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(cell(at(4)))
  })

  it('the arrows go on from one group into the next', () => {
    renderPicker()
    fireEvent.keyDown(cell(at(19)), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cell('🐶'))
  })

  it('stops at the first and at the last emoji', () => {
    renderPicker()
    fireEvent.keyDown(cell(at(0)), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(cell(at(0)))
    fireEvent.keyDown(cell('🐭'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(cell('🐭'))
  })

  it('an emoji focused by hand becomes the tab stop', () => {
    renderPicker()
    fireEvent.focus(cell(at(7)))
    expect(cell(at(7)).tabIndex).toBe(0)
    expect(cell(at(0)).tabIndex).toBe(-1)
  })

  it('a search shows only what it finds, and its emoji is picked by a click', () => {
    const onPick = renderPicker()
    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: { value: 'cat' }
    })
    const results = screen.getByRole('group', { name: 'Results' })
    expect(within(results).getAllByRole('button')).toEqual([cell('🐱')])
    expect(screen.queryByRole('group', { name: 'Smileys' })).toBeNull()
    fireEvent.click(cell('🐱'))
    expect(onPick).toHaveBeenCalledWith('🐱')
  })

  it('an emptied search brings every group back', () => {
    renderPicker()
    const field = screen.getByPlaceholderText('Search')
    fireEvent.change(field, { target: { value: 'cat' } })
    fireEvent.change(field, { target: { value: '' } })
    expect(screen.getByRole('group', { name: 'Smileys' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(
      SMILEYS.length + ANIMALS.length
    )
  })

  it('↓ from the search enters the results', () => {
    renderPicker()
    const field = screen.getByPlaceholderText('Search')
    fireEvent.change(field, { target: { value: 'cat' } })
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(cell('🐱'))
  })

  // The cost of #1358: thousands of cells at each opening. A cell is the
  // button and its glyph, no other element inside (an invisible ripple at
  // 36 px is one more element per emoji)
  it('a cell holds its glyph alone, no element inside it', () => {
    renderPicker()
    const button = cell(at(0))
    expect(button.innerHTML).toBe(at(0))
    fireEvent.mouseDown(button)
    fireEvent.mouseUp(button)
    expect(button.innerHTML).toBe(at(0))
  })
})
