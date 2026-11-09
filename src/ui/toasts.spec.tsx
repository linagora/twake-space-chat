/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ToastHost, showToast } from './toasts'

// A toast of information goes on a click elsewhere, as MUI does; one that
// stays until closed (an error, or one with an action) ignores that click,
// so that its message or its Undo is not lost, and Escape closes it
// (WCAG 2.2.1, Dxxx)

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

async function showAndSettle(
  toast: Parameters<typeof showToast>[0]
): Promise<void> {
  renderWithTheme(<ToastHost />)
  act(() => {
    showToast(toast)
  })
  await screen.findByText(toast.message)
  // MUI listens for a click elsewhere only once the toast has mounted
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('a toast and a click elsewhere', () => {
  it('a toast of information closes on a click elsewhere', async () => {
    await showAndSettle({ message: 'Link copied' })
    fireEvent.click(document.body)
    await waitFor(() => {
      expect(screen.queryByText('Link copied')).toBe(null)
    })
  })

  it('an error stays after a click elsewhere', async () => {
    await showAndSettle({ message: 'Could not leave', isError: true })
    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })
    expect(screen.queryByText('Could not leave')).not.toBe(null)
  })

  it('a toast with an action stays after a click elsewhere', async () => {
    await showAndSettle({
      message: 'Chat deleted',
      action: close => (
        <button type="button" onClick={close}>
          Undo
        </button>
      )
    })
    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })
    expect(screen.queryByText('Chat deleted')).not.toBe(null)
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBe(null)
  })

  it('an error closes with Escape', async () => {
    await showAndSettle({ message: 'Could not leave', isError: true })
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByText('Could not leave')).toBe(null)
    })
  })
})
