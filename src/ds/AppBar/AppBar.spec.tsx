/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AppBar } from './AppBar'

describe('AppBar', () => {
  it('shows the logo and disables the buttons that have no action', () => {
    const onAccount = jest.fn()
    renderWithTheme(
      <AppBar
        labels={{ help: 'Help', apps: 'Twake apps', account: 'My account' }}
        avatar={<span>A</span>}
        onAccount={onAccount}
      />
    )

    expect(screen.getByRole('img', { name: 'Twake Chat' })).not.toBeNull()
    // The one banner of the page, as the bar of the platform is in its place
    expect(screen.getAllByRole('banner')).toHaveLength(1)
    for (const name of ['Help', 'Twake apps']) {
      const button = screen.getByRole('button', { name })
      expect(button.hasAttribute('disabled')).toBe(true)
    }
    fireEvent.click(screen.getByRole('button', { name: 'My account' }))
    expect(onAccount).toHaveBeenCalledTimes(1)
  })

  it('puts the feedback button given, in the bar, before help', () => {
    renderWithTheme(
      <AppBar
        labels={{ help: 'Help', apps: 'Twake apps', account: 'My account' }}
        avatar={<span>A</span>}
        feedback={<button>Something wrong?</button>}
      />
    )

    const feedback = within(screen.getByRole('banner')).getByRole('button', {
      name: 'Something wrong?'
    })
    const help = screen.getByRole('button', { name: 'Help' })
    expect(
      feedback.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('has no feedback button when none is given', () => {
    renderWithTheme(
      <AppBar
        labels={{ help: 'Help', apps: 'Twake apps', account: 'My account' }}
        avatar={<span>A</span>}
      />
    )

    expect(screen.queryByRole('button', { name: 'Something wrong?' })).toBe(
      null
    )
  })
})
