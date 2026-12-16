/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { SettingsScreen } from './SettingsScreen'

let mockSection: string | undefined
let mockAvatar: string | null = null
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
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: mockAvatar })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/** The Settings at `/settings/<section>`, or at `/settings`, on a wide screen. */
function renderAt(
  section: string | undefined,
  avatar: string | null = null,
  hasPicture = true
): void {
  stubMediaBrowser()
  mockSection = section
  mockAvatar = avatar
  const repository = new InMemoryChatRepository({})
  if (avatar && hasPicture) {
    repository.media.set(avatar, {
      data: new Uint8Array([0]),
      mimeType: 'image/png'
    })
  }
  renderInChatApp(<SettingsScreen />, repository)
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

  it('previews the avatar in a dialog without replacing profile content', async () => {
    renderAt('account', 'mxc://localhost/ada')
    const profile = screen.getByTestId('profile-settings')
    const name = within(profile).getByText('Ada')
    const avatar = screen.getByRole('button', { name: 'info.photoLarge' })

    act(() => {
      avatar.focus()
    })
    fireEvent.click(avatar)
    const dialog = await screen.findByRole('dialog', {
      name: 'info.photoLarge'
    })
    const image = await within(dialog).findByRole('img', { name: 'Ada' })
    expect(within(profile).getByText('Ada')).toBe(name)
    expect(profile.contains(dialog)).toBe(false)

    fireEvent.click(image)
    expect(screen.getByRole('dialog')).toBe(dialog)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(avatar)

    fireEvent.click(avatar)
    fireEvent.click(await screen.findByTestId('avatar-preview-backdrop'))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(avatar)
    fireEvent.click(await screen.findByRole('button', { name: 'common.close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(profile).getByText('Ada')).toBe(name)
  })

  it('keeps the default avatar without a preview button', () => {
    renderAt('account')

    expect(screen.queryByRole('button', { name: 'info.photoLarge' })).toBeNull()
  })

  it('moves Tab focus to the close button and restores focus on dismissal', async () => {
    renderAt('account', 'mxc://localhost/ada')
    const avatar = screen.getByRole('button', { name: 'info.photoLarge' })
    act(() => {
      avatar.focus()
    })
    fireEvent.click(avatar)
    const dialog = await screen.findByRole('dialog', {
      name: 'info.photoLarge'
    })
    await within(dialog).findByRole('img', { name: 'Ada' })

    const close = within(dialog).getByRole('button', { name: 'common.close' })
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(document.activeElement).toBe(close)
    fireEvent.click(close)
    await waitFor(() => {
      expect(document.activeElement).toBe(avatar)
    })
  })

  it('announces an unavailable avatar', async () => {
    renderAt('account', 'mxc://localhost/unavailable', false)
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))

    const dialog = within(
      await screen.findByRole('dialog', { name: 'info.photoLarge' })
    )
    expect((await dialog.findByRole('alert')).textContent).toBe(
      'errors.unknown'
    )
    expect(dialog.queryByRole('progressbar')).toBeNull()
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
