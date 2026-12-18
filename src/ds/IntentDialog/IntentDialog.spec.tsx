/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { IntentDialog, type IntentDialogProps } from './IntentDialog'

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

function renderNamed(name: NonNullable<IntentDialogProps['name']>): void {
  renderWithTheme(
    <IntentDialog
      open
      title="Twake"
      error={null}
      onClose={jest.fn()}
      onContainer={jest.fn()}
      name={name}
    />
  )
}

describe('IntentDialog', () => {
  it('is 900 × 800 until the service asks for its size, which it then takes', () => {
    renderDialog(undefined)
    const picker = screen.getByTestId('drive-picker')

    expect(getComputedStyle(picker).width).toBe('900px')
    expect(getComputedStyle(picker).height).toBe('800px')
    picker.style.width = '640px'
    picker.style.height = '480px'
    expect(getComputedStyle(picker).width).toBe('640px')
    expect(getComputedStyle(picker).height).toBe('480px')
  })

  it('is 570 × 680 for the form of Twake Calendar, until the service asks for its size, which it then takes', () => {
    renderNamed('meeting')
    const box = screen.getByTestId('meeting-picker')

    expect(getComputedStyle(box).width).toBe('570px')
    expect(getComputedStyle(box).height).toBe('680px')
    box.style.width = '640px'
    box.style.height = '480px'
    expect(getComputedStyle(box).width).toBe('640px')
    expect(getComputedStyle(box).height).toBe('480px')
  })

  it.each(['drive', 'mail-compose', 'task'] as const)(
    'stays 900 × 800 for the intent %s',
    name => {
      renderNamed(name)
      const box = screen.getByTestId(`${name}-picker`)

      expect(getComputedStyle(box).width).toBe('900px')
      expect(getComputedStyle(box).height).toBe('800px')
    }
  )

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

  it('takes its name from the intents the app opens only', () => {
    const intents: NonNullable<IntentDialogProps['name']>[] = [
      'drive',
      'mail-compose'
    ]
    // @ts-expect-error -- any other word is refused by `npm run typecheck`
    const other: IntentDialogProps['name'] = 'zorgservice'

    for (const name of intents) {
      const { unmount } = renderWithTheme(
        <IntentDialog
          open
          title="Twake"
          error={null}
          onClose={jest.fn()}
          onContainer={jest.fn()}
          name={name}
        />
      )
      expect(screen.getByTestId(`${name}-dialog`)).toBeTruthy()
      unmount()
    }
    expect(other).toBe('zorgservice')
  })
})
