/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsList } from './SettingsList'

describe('SettingsList', () => {
  it('marks the section on screen, opens another, and signs out', () => {
    const onSelect = jest.fn()
    const onSignOut = jest.fn()
    renderWithTheme(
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
        onOpenProfile={jest.fn()}
      />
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

  it('opens the profile when the block of the user is clicked', () => {
    const onOpenProfile = jest.fn()
    renderWithTheme(
      <SettingsList
        title="Settings"
        profile={{ avatar: null, name: 'Alice', id: '@alice:localhost' }}
        sections={[]}
        selectedId={null}
        onSelect={jest.fn()}
        signOutLabel="Sign out"
        signOutIcon={null}
        onSignOut={jest.fn()}
        onOpenProfile={onOpenProfile}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Alice/ }))
    expect(onOpenProfile).toHaveBeenCalledTimes(1)
  })
})
