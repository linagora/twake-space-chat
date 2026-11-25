/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'
import { resetShortcut, saveShortcut } from './shortcutPreferences'

/*
 * Spotchat opens on the key the user chose in Settings › Shortcuts
 * (Clément, 2026-11-20), Ctrl+K (⌘K on a Mac) until then. jsdom reports no
 * Mac: Ctrl is the modifier here.
 */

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

const MOD_SHIFT_P = { code: 'KeyP', mod: true, alt: false, shift: true }

function renderSwitcher(): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <QuickSwitcher />
    </QueryClientProvider>
  )
}
const press = (init: KeyboardEventInit): void => {
  act(() => {
    fireEvent.keyDown(document.body, init)
  })
}
const CTRL_K = { key: 'k', code: 'KeyK', ctrlKey: true }
const CTRL_SHIFT_P = { key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true }
const spotchat = (): HTMLElement | null => screen.queryByRole('combobox')

afterEach(() => {
  act(() => {
    resetShortcut('openSpotchat')
  })
  localStorage.clear()
})

describe('Spotchat on the key of the user', () => {
  it('opens and closes on Ctrl+K while the user changed nothing', () => {
    renderSwitcher()

    press(CTRL_K)
    expect(spotchat()).not.toBeNull()
    press(CTRL_K)
    expect(spotchat()).toBeNull()
  })

  it('opens on the new key once saved, and no longer on Ctrl+K', () => {
    act(() => {
      saveShortcut('openSpotchat', MOD_SHIFT_P)
    })
    renderSwitcher()

    press(CTRL_K)
    expect(spotchat()).toBeNull()

    press(CTRL_SHIFT_P)
    expect(spotchat()).not.toBeNull()
    // The same key closes it
    press(CTRL_SHIFT_P)
    expect(spotchat()).toBeNull()
  })

  it('follows a key changed while the page is open', () => {
    renderSwitcher()

    act(() => {
      saveShortcut('openSpotchat', MOD_SHIFT_P)
    })

    press(CTRL_K)
    expect(spotchat()).toBeNull()
    press(CTRL_SHIFT_P)
    expect(spotchat()).not.toBeNull()
  })

  it('takes Ctrl+Shift+K for no Ctrl+K: one modifier too many', () => {
    renderSwitcher()

    press({ key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true })

    expect(spotchat()).toBeNull()
  })
})
