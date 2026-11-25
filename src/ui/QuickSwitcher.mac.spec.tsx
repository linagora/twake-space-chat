/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'

/*
 * On a Mac, Ctrl counts as ⌘ for every shortcut (Clément, 2026-11-20):
 * Ctrl+K and ⌘K both open Spotchat. jsdom reports no Mac: the platform is
 * set here.
 */

jest.mock('@/ds/platform', () => ({ IS_MAC: true }))
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!other', search: '', state: null }),
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: () => undefined },
      messages: { searchAllMessages: () => Promise.resolve([]) },
      rooms: {
        fetchRoomList: () => Promise.resolve([]),
        fetchPublicRooms: () => Promise.resolve([])
      },
      contacts: {
        fetchAddressBook: null,
        searchContacts: () => Promise.resolve([])
      }
    },
    accountKey: 'account',
    userId: '@alice:twake.app'
  })
}))

const press = (init: KeyboardEventInit): void => {
  act(() => {
    fireEvent.keyDown(document.body, init)
  })
}
const spotchat = (): HTMLElement | null => screen.queryByRole('combobox')

afterEach(() => {
  localStorage.clear()
})

it.each<[string, KeyboardEventInit]>([
  ['⌘K', { key: 'k', code: 'KeyK', metaKey: true }],
  ['Ctrl+K', { key: 'k', code: 'KeyK', ctrlKey: true }]
])('on a Mac, %s opens Spotchat', (_name, init) => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <QuickSwitcher />
    </QueryClientProvider>
  )

  press(init)

  expect(spotchat()).not.toBeNull()
})
