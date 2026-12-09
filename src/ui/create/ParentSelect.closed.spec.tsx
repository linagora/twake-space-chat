/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ParentSelect } from './ParentSelect'
import { NO_PARENT } from './roomForm'

// Bug 2026-12-04: the closed « In the space » field showing « No space » had
// its text pushed ~40 px right of the field padding, as if a logo were
// missing: the empty logo slot of the menu row was copied into the field.
// jsdom has no layout, so the slot is read as what it is in the DOM: an empty
// aria-hidden box before the name. The logo slot is the only aria-hidden
// content of a space label.

const spaces = [
  {
    room: aRoom({ id: '!s:t', name: 'Marketing', isSpace: true }),
    lastActivityAt: 0,
    lastMessage: null
  }
]

function show(value: string): void {
  renderWithTheme(
    <I18nProvider lang="en">
      <ParentSelect value={value} spaces={spaces} onChange={() => undefined} />
    </I18nProvider>
  )
}

describe('the closed « In the space » field', () => {
  it('shows « No space » as its name alone, with no empty logo slot before it', async () => {
    show(NO_PARENT)

    const field = await screen.findByTestId('create-parent-select')
    expect(field.textContent).toBe('No space')
    expect(field.querySelector('[aria-hidden]')).toBeNull()
  })

  it('keeps the empty logo slot on the « No space » row of the open menu, so names line up', async () => {
    show(NO_PARENT)

    fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))

    const row = await screen.findByTestId('create-parent-none')
    expect(row.textContent).toBe('No space')
    const slot = row.querySelector('[aria-hidden]')
    expect(slot).not.toBeNull()
    expect(slot?.childElementCount).toBe(0)
  })

  it('shows the logo and the name of a chosen space', async () => {
    show('!s:t')

    const field = await screen.findByTestId('create-parent-select')
    expect(within(field).getByText('Marketing')).toBeTruthy()
    const logo = field.querySelector('[aria-hidden]')
    expect(logo).not.toBeNull()
    expect(logo?.childElementCount).toBeGreaterThan(0)
  })
})
