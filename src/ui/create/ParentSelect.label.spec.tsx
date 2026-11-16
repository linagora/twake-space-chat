/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ParentSelect } from './ParentSelect'
import { NO_PARENT } from './roomForm'

// UI bench 2026-11-16: with « No space » shown in the closed field, its label
// « In the space » sat over the value (« Dans l'Aucun space »): the empty
// value left the label unshrunk. The label must sit on the border, above the
// value, whatever the choice (the shrunk label is MUI's `data-shrink`).

function show(value: string): void {
  renderWithTheme(
    <I18nProvider lang="fr">
      <ParentSelect value={value} spaces={[]} onChange={() => undefined} />
    </I18nProvider>
  )
}

describe('the label of the « In the space » field', () => {
  it('is lifted off the value while « No space » is shown', async () => {
    show(NO_PARENT)

    const field = await screen.findByTestId('create-parent-select')
    expect(field.textContent).toContain('Aucun')
    // the label itself, not the legend of the outline that repeats it
    const label = screen
      .getAllByText('Dans l’espace')
      .find(element => element.hasAttribute('data-shrink'))
    expect(label?.getAttribute('data-shrink')).toBe('true')
  })
})
