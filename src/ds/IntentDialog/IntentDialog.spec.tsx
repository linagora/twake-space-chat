/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { IntentDialog } from './IntentDialog'

function renderDialog(
  closeButton: { label: string; isShown: boolean } | undefined,
  onClose = jest.fn()
): void {
  renderWithTheme(
    <IntentDialog
      open
      title="Twake Drive"
      error={null}
      onClose={onClose}
      onContainer={jest.fn()}
      closeButton={closeButton}
    />
  )
}

describe('IntentDialog', () => {
  it('is 900 × 800 until the service asks for its size, which it then takes', () => {
    renderDialog(undefined)
    const picker = screen.getByTestId('drive-picker')

    expect(getComputedStyle(picker).width).toBe('900px')
    expect(getComputedStyle(picker).height).toBe('800px')
    // As cozy-interapp writes the `resize` of the service
    picker.style.width = '640px'
    picker.style.height = '480px'
    expect(getComputedStyle(picker).width).toBe('640px')
    expect(getComputedStyle(picker).height).toBe('480px')
  })

  it('shows its close button only when asked, and closes on it and on Escape', () => {
    const onClose = jest.fn()
    renderDialog({ label: 'Close', isShown: true }, onClose)

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.keyDown(screen.getByTestId('drive-picker'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('leaves the close button to the service once it shows its own', () => {
    renderDialog({ label: 'Close', isShown: false })

    expect(screen.queryByRole('button', { name: 'Close' })).toBe(null)
  })
})
