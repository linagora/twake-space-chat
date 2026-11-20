/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ShortcutsDialog } from './ShortcutsDialog'

// Help › Keyboard shortcuts on a Mac (visual audit, 2026-11-20): the fixed
// keys use the words of the platform, as the five of Settings › Shortcuts
// do (⌘, ⌥, ⇧), never « Shift ». jsdom reports no Mac: the platform is set
// here.

jest.mock('@/ds/platform', () => ({ IS_MAC: true }))

const keysShown = (): string[] =>
  [...screen.getByTestId('shortcuts-list').querySelectorAll('kbd')].map(
    kbd => kbd.textContent
  )

describe('ShortcutsDialog on a Mac', () => {
  it('writes the fixed keys with ⇧, as the keys of the actions', () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <ShortcutsDialog onClose={() => undefined} />
      </I18nProvider>
    )

    const keys = keysShown()
    expect(keys.slice(0, 5)).toEqual([
      '⌘ + K',
      '⌥ + ↑',
      '⌥ + ↓',
      '⌥ + T',
      '⌥ + ⇧ + T'
    ])
    expect(keys.slice(5)).toEqual(
      expect.arrayContaining(['F6', '⇧ + F6', 'Enter', '⇧ + Enter', 'Esc'])
    )
    expect(keys.some(text => text.includes('Shift'))).toBe(false)
  })
})
