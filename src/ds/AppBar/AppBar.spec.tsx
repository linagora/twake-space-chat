/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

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
})
