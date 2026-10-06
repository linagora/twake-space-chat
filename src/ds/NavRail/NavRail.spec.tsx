/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { NavRail } from './NavRail'

const theme = createTheme({
  cssVariables: true,
  colorSchemes: { light: true, dark: true }
})

describe('NavRail', () => {
  it('marks the current item, wires the others, and disables an item without an action', () => {
    const onSettings = jest.fn()
    render(
      <ThemeProvider theme={theme}>
        <NavRail
          items={[
            { key: 'contacts', icon: null, label: 'Contacts' },
            {
              key: 'discussions',
              icon: null,
              label: 'Discussions',
              isSelected: true,
              onClick: jest.fn()
            },
            {
              key: 'settings',
              icon: null,
              label: 'Settings',
              onClick: onSettings
            }
          ]}
        />
      </ThemeProvider>
    )

    const contacts = screen.getByRole('button', { name: 'Contacts' })
    const discussions = screen.getByRole('button', { name: 'Discussions' })
    const settings = screen.getByRole('button', { name: 'Settings' })
    expect(contacts.hasAttribute('disabled')).toBe(true)
    expect(discussions.getAttribute('aria-current')).toBe('page')
    expect(settings.getAttribute('aria-current')).toBeNull()
    fireEvent.click(settings)
    expect(onSettings).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })
})
