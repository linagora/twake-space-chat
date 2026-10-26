/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ShortcutsDialog } from './ShortcutsDialog'

describe('ShortcutsDialog', () => {
  it('lists the keys the app handles, under a named dialog', () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <ShortcutsDialog onClose={() => undefined} />
      </I18nProvider>
    )
    expect(
      screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    ).toBeTruthy()
    expect(screen.getByText('Ctrl or ⌘ + K')).toBeTruthy()
    expect(screen.getByText('F6')).toBeTruthy()
  })
})
