/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type BottomNavItem } from '@/ds/BottomNav/BottomNav'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SectionsMenu } from './lazyPanels'

let mockIsTeamsTab = true
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))
jest.mock('./useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
let mockSections: BottomNavItem[] = []
jest.mock('./useSections', () => ({ useSections: () => mockSections }))

const onActivity = jest.fn()

beforeEach(() => {
  mockIsTeamsTab = true
  mockSections = [
    {
      key: 'activity',
      icon: null,
      label: 'Activity',
      badge: { count: 2, label: '2 mentions', isAlert: true },
      'data-testid': 'nav-activity',
      onClick: onActivity
    },
    {
      key: 'chat',
      icon: null,
      label: 'Chat',
      isSelected: true,
      badge: { count: 5, label: '5 unread' },
      'data-testid': 'nav-chat'
    }
  ]
})

async function findMenuButton(): Promise<HTMLElement> {
  renderWithTheme(<SectionsMenu />)
  return screen.findByTestId('sections-menu')
}

describe('SectionsMenu', () => {
  it('is for a tab of Teams only', async () => {
    mockIsTeamsTab = false
    renderWithTheme(<SectionsMenu />)
    await import('./SectionsMenu')

    expect(screen.queryByTestId('sections-menu')).toBe(null)
  })

  it('opens the sections by their name, with the one on screen marked', async () => {
    fireEvent.click(await findMenuButton())

    expect(screen.getByTestId('nav-activity').textContent).toBe('Activity2')
    expect(
      screen.getByTestId('nav-activity').getAttribute('aria-current')
    ).toBe(null)
    expect(screen.getByTestId('nav-chat').getAttribute('aria-current')).toBe(
      'page'
    )
  })

  it('closes on the section that was picked', async () => {
    fireEvent.click(await findMenuButton())
    fireEvent.click(screen.getByTestId('nav-activity'))

    expect(onActivity).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(screen.queryByTestId('nav-activity')).toBe(null)
    })
  })

  it('says before it opens what waits in another section', async () => {
    const button = await findMenuButton()

    expect(button.getAttribute('aria-label')).toBe('frame.rail · 2 mentions')
  })
})
