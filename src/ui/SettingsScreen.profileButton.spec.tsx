/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { SettingsScreen } from './SettingsScreen'

const navigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => navigate,
  useParams: () => ({}),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: () => Promise.resolve() })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start }: { start: unknown }) => start,
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// Need of 2026-11-19 (feedback batch, lot B): the block at the top of the
// Settings menu (avatar, name, id) is a button with a chevron on its right
// that opens the « Profile » section.
describe('SettingsScreen, the profile block', () => {
  beforeEach(() => {
    navigate.mockClear()
    stubMediaBrowser()
    renderInChatApp(<SettingsScreen />, new InMemoryChatRepository({}))
  })

  it('is a button that holds the name and the Matrix id', () => {
    const button = screen.getByRole('button', { name: /Ada/ })
    expect(button.textContent).toContain('Ada')
    expect(button.textContent).toContain('@')
  })

  it('shows a chevron on its right', () => {
    const button = screen.getByRole('button', { name: /Ada/ })
    expect(
      button.querySelector('svg:not([data-testid="avatar"])')
    ).not.toBeNull()
  })

  it('opens the Profile section when clicked', () => {
    fireEvent.click(screen.getByRole('button', { name: /Ada/ }))
    expect(navigate).toHaveBeenCalledWith('/settings/account')
  })
})
