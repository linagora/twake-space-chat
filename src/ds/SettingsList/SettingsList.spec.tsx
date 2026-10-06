/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { SettingsList } from './SettingsList'

const theme = createTheme({
  cssVariables: true,
  colorSchemes: { light: true, dark: true }
})

describe('SettingsList', () => {
  it('marks the section on screen, opens another, and signs out', () => {
    const onSelect = jest.fn()
    const onSignOut = jest.fn()
    render(
      <ThemeProvider theme={theme}>
        <SettingsList
          title="Settings"
          profile={{ avatar: null, name: 'Alice', id: '@alice:localhost' }}
          sections={[
            {
              id: 'notifications',
              label: 'Notifications',
              icon: null,
              'data-testid': 'open-notifications'
            },
            { id: 'about', label: 'About', icon: null }
          ]}
          selectedId="notifications"
          onSelect={onSelect}
          signOutLabel="Sign out"
          signOutIcon={null}
          onSignOut={onSignOut}
        />
      </ThemeProvider>
    )

    expect(screen.getByText('@alice:localhost')).toBeTruthy()
    const notifications = screen.getByTestId('open-notifications')
    const about = screen.getByRole('button', { name: 'About' })
    expect(notifications.getAttribute('aria-current')).toBe('page')
    expect(about.getAttribute('aria-current')).toBeNull()
    fireEvent.click(about)
    expect(onSelect).toHaveBeenCalledWith('about')
    // The list holds its sections only: the sign-out is outside it
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
