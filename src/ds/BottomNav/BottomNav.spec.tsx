/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { hasPageRing, RED } from '@/test/badge'
import { px } from '@/test/cssPx'
import { renderWithTheme } from '@/test/renderWithTheme'

import { BottomNav, type BottomNavItem } from './BottomNav'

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

// Clément, 2026-11-09: the current item shows its filled icon, in the same
// grey as the others; the filled icon, the grey pill and aria-current tell it
describe('BottomNav, the current item', () => {
  const item = (
    key: string,
    extra: Partial<BottomNavItem> = {}
  ): BottomNavItem => ({
    key,
    label: key,
    icon: <i data-testid={`${key}-outline`} />,
    selectedIcon: <i data-testid={`${key}-filled`} />,
    onClick: () => undefined,
    ...extra
  })

  it('the current item shows its filled icon, the others their outline', () => {
    renderWithTheme(
      <BottomNav
        items={[item('chat', { isSelected: true }), item('settings')]}
      />
    )

    const chat = screen.getByRole('button', { name: 'chat' })
    const settings = screen.getByRole('button', { name: 'settings' })
    expect(within(chat).queryByTestId('chat-filled')).not.toBeNull()
    expect(within(chat).queryByTestId('chat-outline')).toBeNull()
    expect(within(settings).queryByTestId('settings-outline')).not.toBeNull()
    expect(within(settings).queryByTestId('settings-filled')).toBeNull()
  })

  it('a current item without a filled icon keeps its icon', () => {
    const noFilled = { selectedIcon: undefined, isSelected: true }
    renderWithTheme(<BottomNav items={[item('contacts', noFilled)]} />)

    const contacts = screen.getByRole('button', { name: 'contacts' })
    expect(within(contacts).queryByTestId('contacts-outline')).not.toBeNull()
  })

  it('the current item is the same grey as the others, icon and label', () => {
    renderWithTheme(
      <BottomNav
        items={[item('chat', { isSelected: true }), item('settings')]}
      />
    )

    const chat = screen.getByRole('button', { name: 'chat' })
    const settings = screen.getByRole('button', { name: 'settings' })
    // The icon and the label take the colour of the button (inherit)
    expect(getComputedStyle(chat).color).toBe(getComputedStyle(settings).color)
    expect(chat.getAttribute('aria-current')).toBe('page')
  })

  it('a count waiting on an item is blue, not red', () => {
    renderWithTheme(
      <BottomNav
        items={[
          item('chat', {
            isSelected: true,
            badge: { count: 3, label: '3 unread' }
          })
        ]}
      />
    )

    expect(
      getComputedStyle(screen.getByRole('img', { name: '3 unread' }))
        .backgroundColor
    ).toBe('var(--twake-palette-primary-main)')
  })

  // The bell of Activity: the mentions target the user, their count is red
  it('an alert count is red, it targets the user', () => {
    renderWithTheme(
      <BottomNav
        items={[
          item('activity', {
            badge: { count: 2, label: '2 mentions', isAlert: true }
          })
        ]}
      />
    )

    expect(
      getComputedStyle(screen.getByRole('img', { name: '2 mentions' }))
        .backgroundColor
    ).toBe(RED)
  })

  // Clément, 2026-11-09: a badge that sits on an icon has a 2 px ring of the
  // page around it
  it('a count waiting on an item has a 2 px ring of the page around it', () => {
    renderWithTheme(
      <BottomNav
        items={[item('chat', { badge: { count: 3, label: '3 unread' } })]}
      />
    )

    expect(hasPageRing(screen.getByRole('img', { name: '3 unread' }))).toBe(
      true
    )
  })

  it('a badge stays 16 px high, its text at 10 px', () => {
    renderWithTheme(
      <BottomNav
        items={[item('chat', { badge: { count: 3, label: '3 unread' } })]}
      />
    )

    const style = getComputedStyle(
      screen.getByRole('img', { name: '3 unread' })
    )
    expect([px(style.height), px(style.fontSize)]).toEqual([16, 10])
  })
})
