/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { SHORTCUT_ACTIONS, type ShortcutAction } from '@/domain/shortcuts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'
import { ShortcutsSettings } from './ShortcutsSettings'
import { ChatAppProvider } from './chatAppContext'
import { resetShortcut } from './shortcutPreferences'

/*
 * Settings › Shortcuts (Clément, 2026-11-20): one row per action, its key,
 * « Change » and, once the key is not the default one, « Reset ». « Change »
 * records the next key combination: a key the app accepts is saved, a key
 * it refuses says why and waits for another one; Escape gives up.
 *
 * jsdom reports no Mac (its user agent says « darwin »): Ctrl is the
 * modifier here, the ⌘ of a Mac is the domain spec's.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/settings/shortcuts', search: '', key: 'k' })
}))

const ME = '@me:twake.app'

function renderSettings(): { analytics: InMemoryAnalytics } {
  stubMediaBrowser()
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <I18nProvider lang="en">
          <ShortcutsSettings />
          {/* Spotchat listens to the whole page, as in the app */}
          <QuickSwitcher />
        </I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { analytics }
}

afterEach(() => {
  // The store lives as long as the page: every test starts on the defaults
  act(() => {
    SHORTCUT_ACTIONS.forEach(action => {
      resetShortcut(action)
    })
  })
  localStorage.clear()
})

const row = (action: ShortcutAction): HTMLElement =>
  screen.getByTestId(`shortcut-${action}`)
/** The key the row shows, in its `<kbd>`. */
const keyOf = (action: ShortcutAction): string => {
  const kbd = row(action).querySelector('kbd')
  if (!kbd) throw new Error(`the row of ${action} shows no <kbd>`)
  return kbd.textContent
}
/** What the row calls the action: its text without the key and the buttons. */
const labelOf = (action: ShortcutAction): string => {
  const copy = row(action).cloneNode(true) as HTMLElement
  copy.querySelectorAll('kbd, button').forEach(element => {
    element.remove()
  })
  return copy.textContent.trim()
}
const recorder = (action: ShortcutAction): HTMLElement =>
  screen.getByTestId(`shortcut-recorder-${action}`)
const change = (action: ShortcutAction): HTMLElement => {
  fireEvent.click(screen.getByTestId(`shortcut-change-${action}`))
  return recorder(action)
}
/** A key pressed where the keyboard is. */
const pressKey = (init: KeyboardEventInit): boolean =>
  fireEvent.keyDown(document.activeElement ?? document.body, init)
const spotchat = (): HTMLElement | null => screen.queryByRole('combobox')

const ALT_N = { key: 'n', code: 'KeyN', altKey: true }

describe('Settings › Shortcuts', () => {
  it('lists the five actions, each with its name, its key and « Change »', () => {
    renderSettings()

    SHORTCUT_ACTIONS.forEach(action => {
      expect(labelOf(action)).not.toBe('')
      expect(
        within(row(action)).getByRole('button', { name: 'Change' })
      ).toBeTruthy()
    })
    // Five different names
    expect(new Set(SHORTCUT_ACTIONS.map(labelOf)).size).toBe(5)
    expect(keyOf('openSpotchat')).toBe('Ctrl + K')
    expect(keyOf('previousRoom')).toBe('Alt + ↑')
    expect(keyOf('nextRoom')).toBe('Alt + ↓')
    expect(keyOf('openThread')).toBe('Alt + T')
    expect(keyOf('closeThread')).toBe('Alt + W')
    // Every key the default one: nothing to reset
    SHORTCUT_ACTIONS.forEach(action => {
      expect(screen.queryByTestId(`shortcut-reset-${action}`)).toBeNull()
    })
  })

  it('« Change » waits for the new keys, the keyboard on it', () => {
    renderSettings()

    const recording = change('nextRoom')

    expect(within(recording).getByText('Press the new keys')).toBeTruthy()
    expect(recording.contains(document.activeElement)).toBe(true)
  })

  it('saves the keys pressed, shows them and offers « Reset »', () => {
    const { analytics } = renderSettings()
    change('nextRoom')

    pressKey(ALT_N)

    expect(screen.queryByTestId('shortcut-recorder-nextRoom')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Alt + N')
    expect(screen.getByTestId('shortcut-reset-nextRoom')).toBeTruthy()
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'shortcut_changed', action: 'nextRoom' })
    )
  })

  it('waits while a modifier alone is held, as the user reaches for the key', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: 'Alt', code: 'AltLeft', altKey: true })

    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(recorder('nextRoom')).toBeTruthy()
    pressKey(ALT_N)
    expect(keyOf('nextRoom')).toBe('Alt + N')
  })

  it('refuses the key of another action, names that action and waits for another key', () => {
    const { analytics } = renderSettings()
    change('nextRoom')

    pressKey({ key: 'ArrowUp', code: 'ArrowUp', altKey: true })

    const error = screen.getByTestId('shortcut-error')
    expect(error.getAttribute('role')).toBe('alert')
    expect(error.textContent).toContain(labelOf('previousRoom'))
    expect(recorder('nextRoom')).toBeTruthy()
    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'shortcut_changed' })
    )
    // Another key then goes through
    pressKey(ALT_N)
    expect(keyOf('nextRoom')).toBe('Alt + N')
    expect(keyOf('previousRoom')).toBe('Alt + ↑')
  })

  it('refuses a key without Ctrl or Alt, and a key of the browser or the app, saying why', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: 'n', code: 'KeyN' })
    const noModifier = screen.getByTestId('shortcut-error').textContent
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(recorder('nextRoom')).toBeTruthy()

    // Bold in the composer
    pressKey({ key: 'b', code: 'KeyB', ctrlKey: true })
    const reserved = screen.getByTestId('shortcut-error').textContent
    expect(recorder('nextRoom')).toBeTruthy()

    expect(noModifier).toBeTruthy()
    expect(reserved).toBeTruthy()
    expect(reserved).not.toBe(noModifier)
  })

  it('Escape gives up: the former key stays, nothing is saved', () => {
    const { analytics } = renderSettings()
    change('nextRoom')
    pressKey({ key: 'n', code: 'KeyN' })

    pressKey({ key: 'Escape', code: 'Escape' })

    expect(screen.queryByTestId('shortcut-recorder-nextRoom')).toBeNull()
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Alt + ↓')
    expect(screen.queryByTestId('shortcut-reset-nextRoom')).toBeNull()
    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'shortcut_changed' })
    )
  })

  it('lets Tab move on: the recorder is no keyboard trap', () => {
    renderSettings()
    change('nextRoom')

    const isLeftToTheBrowser = pressKey({ key: 'Tab', code: 'Tab' })

    expect(isLeftToTheBrowser).toBe(true)
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('closeThread')).toBe('Alt + W')
    expect(screen.queryByTestId('shortcut-reset-nextRoom')).toBeNull()
  })

  it('Ctrl+K pressed in the recorder goes to the recorder, it does not open Spotchat', () => {
    renderSettings()
    // Elsewhere on the page, Ctrl+K opens Spotchat, and again closes it
    act(() => {
      fireEvent.keyDown(document.body, {
        key: 'k',
        code: 'KeyK',
        ctrlKey: true
      })
    })
    expect(spotchat()).not.toBeNull()
    act(() => {
      fireEvent.keyDown(document.body, {
        key: 'k',
        code: 'KeyK',
        ctrlKey: true
      })
    })
    expect(spotchat()).toBeNull()
    change('nextRoom')

    act(() => {
      pressKey({ key: 'k', code: 'KeyK', ctrlKey: true })
    })

    expect(spotchat()).toBeNull()
    // Spotchat's own key: refused, and said so
    expect(screen.getByTestId('shortcut-error').textContent).toContain(
      labelOf('openSpotchat')
    )
  })

  it('« Reset » gives the action its default key back', () => {
    const { analytics } = renderSettings()
    change('nextRoom')
    pressKey(ALT_N)

    fireEvent.click(screen.getByTestId('shortcut-reset-nextRoom'))

    expect(keyOf('nextRoom')).toBe('Alt + ↓')
    expect(screen.queryByTestId('shortcut-reset-nextRoom')).toBeNull()
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'shortcut_reset', action: 'nextRoom' })
    )
  })

  it('frees the former key of an action once it has a new one', () => {
    renderSettings()
    change('previousRoom')
    pressKey({ key: 'p', code: 'KeyP', altKey: true })

    change('nextRoom')
    pressKey({ key: 'ArrowUp', code: 'ArrowUp', altKey: true })

    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Alt + ↑')
    expect(keyOf('previousRoom')).toBe('Alt + P')
  })
})
