/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { SettingsScreen } from './SettingsScreen'

let mockSection: string | undefined
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useParams: () => ({ section: mockSection }),
  useLocation: () => ({ pathname: '/settings', search: '', key: 'k' }),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: () => Promise.resolve() })
}))
// The frame around the screen: both panes, the list and the section
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/** The Settings at `/settings/<section>`, or at `/settings`, on a wide screen. */
function renderAt(section: string | undefined): void {
  stubMediaBrowser()
  mockSection = section
  renderInChatApp(<SettingsScreen />, new InMemoryChatRepository({}))
}

const profileBlock = (): HTMLElement => screen.getByTestId('settings-profile')

// Feedback of 2026-11-25 (Clément): the « Profile » row of the Settings menu
// said again what the block of the user at its top already opens. The row
// goes; the block is the way to Profile, and shows it as the page on screen
// the way a selected row does.
describe('SettingsScreen, Profile opened from the block of the user', () => {
  it('lists no « Profile » row among the sections', () => {
    renderAt(undefined)

    expect(screen.queryByTestId('open-account')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'profileSettings.title' })
    ).toBeNull()
  })

  it('still lists the other sections', () => {
    renderAt(undefined)

    expect(screen.getByRole('button', { name: 'accounts.title' })).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'notifications.title' })
    ).toBeTruthy()
  })

  it('Profile is still the section a wide screen shows first', () => {
    renderAt(undefined)

    expect(screen.getByTestId('settings-account')).toBeTruthy()
  })

  it('Profile is still reached at /settings/account', () => {
    renderAt('account')

    expect(screen.getByTestId('settings-account')).toBeTruthy()
  })

  it('at /settings/account the block of the user is the current page', () => {
    renderAt('account')

    expect(profileBlock().getAttribute('aria-current')).toBe('page')
  })

  it('on a wide screen showing Profile first, the block of the user is the current page', () => {
    renderAt(undefined)

    expect(profileBlock().getAttribute('aria-current')).toBe('page')
  })

  it('with another section open, that row is the current page, not the block', () => {
    renderAt('notifications')

    expect(profileBlock().getAttribute('aria-current')).toBeNull()
    expect(
      screen
        .getByRole('button', { name: 'notifications.title' })
        .getAttribute('aria-current')
    ).toBe('page')
  })
})
