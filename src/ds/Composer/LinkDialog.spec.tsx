/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { LinkDialog } from './LinkDialog'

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

    expect(placeId).not.toBeNull()
    const place = document.getElementById(placeId ?? '')
    expect(place).not.toBeNull()
    expect(screen.queryByText('Enter a web address.')).toBeNull()

    fireEvent.change(field, { target: { value: 'not a web address' } })

    expect(field.getAttribute('aria-describedby')).toBe(placeId)
    expect(place?.textContent).toBe('Enter a web address.')
  })
})
