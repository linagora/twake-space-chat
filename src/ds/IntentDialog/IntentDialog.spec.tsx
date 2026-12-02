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
    // As cozy-interapp writes the `resize` of the service
    picker.style.width = '640px'
    picker.style.height = '480px'
    expect(getComputedStyle(picker).width).toBe('640px')
    expect(getComputedStyle(picker).height).toBe('480px')
  })

  /*
   * Need of 2026-12-02 (Clément, D868): the box of Chat STARTS at the size of
   * the form of Twake Calendar, 570 px wide (the width Calendar asks for by
   * `resize`) and 680 px high, until the service asks for another size. The
   * single dialog (no second dialog inside it) needs
   * linagora/twake-calendar-frontend#2218: below 600 px Calendar still keeps
   * 32 px around its own dialog.
   */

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

  /*
   * Need of 2026-11-09 (Clément): a dialog closed is counted by the static id
   * of its root (`dialog_left`), never named after anything the app did not
   * choose. Its name is one of the intents the app opens, so that no caller
   * can put a name of a service, a file or a person in it.
   */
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
