/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { BottomNav } from './BottomNav'

describe('BottomNav', () => {
  it('marks the current item, wires the others, disables an item without an action and badges what waits', () => {
    const onSettings = jest.fn()
    renderWithTheme(
      <BottomNav
        items={[
          { key: 'contacts', icon: null, label: 'Contacts' },
          {
            key: 'chat',
            icon: null,
            label: 'Chat',
            isSelected: true,
            badge: { count: 3, label: '3 unread' },
            onClick: jest.fn()
          },
          {
            key: 'settings',
            icon: null,
            label: 'Settings',
            badge: { count: 0, label: 'none' },
            onClick: onSettings
          }
        ]}
      />
    )

    const contacts = screen.getByRole('button', { name: 'Contacts' })
    const chat = screen.getByRole('button', { name: /Chat$/ })
    const settings = screen.getByRole('button', { name: 'Settings' })
    expect(contacts.hasAttribute('disabled')).toBe(true)
    expect(chat.getAttribute('aria-current')).toBe('page')
    expect(settings.getAttribute('aria-current')).toBeNull()
    expect(screen.getByRole('img', { name: '3 unread' })).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'none' })).toBeNull()
    fireEvent.click(settings)
    expect(onSettings).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })
})
