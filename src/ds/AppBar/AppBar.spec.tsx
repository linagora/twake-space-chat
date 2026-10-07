/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { AppBar } from './AppBar'

const theme = createTheme({
  cssVariables: true,
  colorSchemes: { light: true, dark: true }
})

describe('AppBar', () => {
  it('shows the logo and disables the buttons that have no action', () => {
    const onAccount = jest.fn()
    render(
      <ThemeProvider theme={theme}>
        <AppBar
          labels={{ help: 'Help', apps: 'Twake apps', account: 'My account' }}
          avatar={<span>A</span>}
          onAccount={onAccount}
        />
      </ThemeProvider>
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
