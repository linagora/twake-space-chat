/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { SHORTCUT_ACTIONS } from '@/domain/shortcuts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ShortcutsDialog } from './ShortcutsDialog'
import { resetShortcut, saveShortcut } from './shortcutPreferences'

// Help › Keyboard shortcuts (D379) shows the keys the user chose in Settings
// › Shortcuts (Clément, 2026-11-20), then the fixed keys of the app. jsdom
// reports no Mac: Ctrl is the modifier here.

const renderDialog = (): void => {
  renderWithTheme(
    <I18nProvider lang="en">
      <ShortcutsDialog onClose={() => undefined} />
    </I18nProvider>
  )
}
const keysShown = (): string[] =>
  [...screen.getByTestId('shortcuts-list').querySelectorAll('kbd')].map(
    kbd => kbd.textContent
  )

afterEach(() => {
  act(() => {
    SHORTCUT_ACTIONS.forEach(action => {
      resetShortcut(action)
    })
  })
  localStorage.clear()
})

describe('ShortcutsDialog', () => {
  it('lists the keys the app handles, under a named dialog', () => {
    renderDialog()

    expect(
      screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    ).toBeTruthy()
    expect(screen.getByText('Ctrl + K')).toBeTruthy()
    expect(screen.getByText('F6')).toBeTruthy()
  })

  it('lists the five actions first, with their keys, then the fixed keys', () => {
    renderDialog()

    const keys = keysShown()
    expect(keys.slice(0, 5)).toEqual([
      'Ctrl + K',
      'Alt + ↑',
      'Alt + ↓',
      'Alt + T',
      'Alt + Shift + T'
    ])
    expect(keys.slice(5)).toEqual(
      expect.arrayContaining([
        'F6',
        'Shift + F6',
        'Enter',
        'Shift + Enter',
        'Esc'
      ])
    )
  })

  it('shows the key the user chose, not the default one', () => {
    act(() => {
      saveShortcut('nextRoom', {
        code: 'KeyN',
        mod: false,
        alt: true,
        shift: false
      })
      saveShortcut('openSpotchat', {
        code: 'KeyP',
        mod: true,
        alt: false,
        shift: true
      })
    })

    renderDialog()

    expect(keysShown().slice(0, 5)).toEqual([
      'Ctrl + Shift + P',
      'Alt + ↑',
      'Alt + N',
      'Alt + T',
      'Alt + Shift + T'
    ])
    expect(screen.queryByText('Alt + ↓')).toBeNull()
    expect(screen.queryByText('Ctrl + K')).toBeNull()
  })
})
