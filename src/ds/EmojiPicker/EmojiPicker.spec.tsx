/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPicker } from './EmojiPicker'

const theme = createTheme({ cssVariables: true })

const renderPicker = (onPick = jest.fn()): jest.Mock => {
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
            { label: 'Recent', emojis: ['🎉'] },
            { label: 'Smileys', emojis: ['😀', '😃'] }
          ]}
          labelFor={emoji => `Insert ${emoji}`}
          search={{
            label: 'Search',
            resultsLabel: 'Results',
            emptyLabel: 'Nothing',
            find: query => (query === 'sm' ? ['😃'] : [])
          }}
          onPick={onPick}
        />
      </ThemeProvider>
    </I18n>
  )
  return onPick
}

describe('EmojiPicker', () => {
  it('moves with the arrows, with no name under the grid', () => {
    renderPicker()
    const first = screen.getByRole('button', { name: 'Insert 🎉' })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Insert 😀' })
    )
    fireEvent.keyDown(screen.getByRole('button', { name: 'Insert 😀' }), {
      key: 'ArrowRight'
    })
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Insert 😃' })
    )
    expect(screen.queryByTestId('emoji-name')).toBeNull()
  })

  it('enters the grid with the down arrow from the search field', () => {
    renderPicker()
    fireEvent.keyDown(screen.getByPlaceholderText('Search'), {
      key: 'ArrowDown'
    })
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Insert 🎉' })
    )
  })

  // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the grid
  it.each([
    ['Alt+→', { key: 'ArrowRight', altKey: true }],
    ['Alt+↓', { key: 'ArrowDown', altKey: true }],
    ['Ctrl+↑', { key: 'ArrowUp', ctrlKey: true }],
    ['⌘+←', { key: 'ArrowLeft', metaKey: true }]
  ])(
    'leaves %s to the page: the keyboard stays on the emoji',
    (_name, init) => {
      renderPicker()
      const second = screen.getByRole('button', { name: 'Insert 😀' })
      second.focus()

      const allowed = fireEvent.keyDown(second, init)

      expect(allowed).toBe(true)
      expect(document.activeElement).toBe(second)
    }
  )

  it('stays in the search field on Alt+↓, and leaves the key to the page', () => {
    renderPicker()
    const field = screen.getByPlaceholderText('Search')
    field.focus()

    const allowed = fireEvent.keyDown(field, {
      key: 'ArrowDown',
      altKey: true
    })

    expect(allowed).toBe(true)
    expect(document.activeElement).toBe(field)
  })

  it('shows only what the search finds, and says when nothing matches', () => {
    const onPick = renderPicker()
    const field = screen.getByPlaceholderText('Search')
    fireEvent.change(field, { target: { value: 'sm' } })
    expect(screen.getAllByTestId('emoji')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Insert 😃' }))
    expect(onPick).toHaveBeenCalledWith('😃')
    fireEvent.change(field, { target: { value: 'zzz' } })
    expect(screen.getByTestId('emoji-empty').textContent).toBe('Nothing')
  })
  it('keeps a wide glyph inside its cell (D514)', () => {
    renderPicker()
    const cell = screen.getByRole('button', { name: 'Insert 🎉' })
    expect(getComputedStyle(cell).overflow).toBe('hidden')
  })
})
