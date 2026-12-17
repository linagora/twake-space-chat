/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ParentSelect } from './ParentSelect'
import { NO_PARENT } from './roomForm'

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
    const label = screen
      .getAllByText('Dans l’espace')
      .find(element => element.hasAttribute('data-shrink'))
    expect(label?.getAttribute('data-shrink')).toBe('true')
  })
})
