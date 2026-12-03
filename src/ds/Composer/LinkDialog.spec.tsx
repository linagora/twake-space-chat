/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { LinkDialog } from './LinkDialog'

/*
 * Emil audit, 2026-12-03 (layout-shift): the line under the address is
 * reserved, so that « not a web address » never pushes the buttons down.
 */
const labels = {
  title: 'Add a link',
  textLabel: 'Text',
  urlLabel: 'Address',
  invalidLabel: 'Enter a web address.',
  confirmLabel: 'Add',
  cancelLabel: 'Cancel'
}

describe('LinkDialog, the address of the link', () => {
  it('has a place for its error before it is wrong, and says it in that place', () => {
    renderWithTheme(
      <LinkDialog
        target={{ from: 0, to: 0, text: '', url: '' }}
        labels={labels}
        onSubmit={jest.fn()}
        onCancel={jest.fn()}
      />
    )
    const field = screen.getByRole('textbox', { name: 'Address' })
    const placeId = field.getAttribute('aria-describedby')

    // The place is there before any error, and empty of words
    expect(placeId).not.toBeNull()
    const place = document.getElementById(placeId ?? '')
    expect(place).not.toBeNull()
    expect(screen.queryByText('Enter a web address.')).toBeNull()

    fireEvent.change(field, { target: { value: 'not a web address' } })

    // The same place says it: nothing was inserted
    expect(field.getAttribute('aria-describedby')).toBe(placeId)
    expect(place?.textContent).toBe('Enter a web address.')
  })
})
