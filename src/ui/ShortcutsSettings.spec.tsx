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
      // « Change » says which action it changes (visual audit, 2026-11-20)
      expect(
        within(row(action)).getByRole('button', {
          name: `Change: ${labelOf(action)}`
        })
      ).toBeTruthy()
    })
    // Five different names, five different « Change »
    expect(new Set(SHORTCUT_ACTIONS.map(labelOf)).size).toBe(5)
    expect(screen.getAllByRole('button', { name: /^Change: / })).toHaveLength(5)
    expect(
      screen.getByRole('button', { name: 'Change: Next channel' })
    ).toBeTruthy()
    expect(keyOf('openSpotchat')).toBe('Ctrl + K')
    expect(keyOf('previousRoom')).toBe('Alt + ↑')
    expect(keyOf('nextRoom')).toBe('Alt + ↓')
    expect(keyOf('openThread')).toBe('Alt + T')
    expect(keyOf('closeThread')).toBe('Alt + Shift + T')
    // Every key the default one: nothing to reset
    SHORTCUT_ACTIONS.forEach(action => {
      expect(screen.queryByTestId(`shortcut-reset-${action}`)).toBeNull()
    })
  })

  it('« Reset » says which action it gives its key back to', () => {
    renderSettings()
    change('nextRoom')

    pressKey(ALT_N)

    expect(
      screen.getByRole('button', { name: 'Reset: Next channel' })
    ).toBeTruthy()
  })

  it('names the recorder after its action, and shows no refusal before a key', () => {
    renderSettings()
    change('nextRoom')

    const field = screen.getByRole('textbox', { name: 'Next channel' })

    expect(field).toBe(document.activeElement)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(field.getAttribute('aria-invalid')).not.toBe('true')
  })

  it('ties a refusal to the field: the field is invalid and described by the reason', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: 'n', code: 'KeyN' })

    const field = screen.getByRole('textbox', { name: 'Next channel' })
    const error = screen.getByRole('alert')
    expect(error.getAttribute('data-testid')).toBe('shortcut-error')
    expect(error.textContent).not.toBe('')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    const describedBy = (field.getAttribute('aria-describedby') ?? '').split(
      /\s+/
    )
    expect(error.id).not.toBe('')
    expect(describedBy).toContain(error.id)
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

  it('clears a refusal on save without refocusing « Change » after a mouse click', () => {
    renderSettings()
    const button = screen.getByRole('button', { name: 'Change: Next channel' })
    fireEvent.click(button, { detail: 1 })

    pressKey({ key: 'n', code: 'KeyN' })
    expect(screen.getByRole('alert')).toBeTruthy()

    pressKey(ALT_N)
    expect(keyOf('nextRoom')).toBe('Alt + N')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.activeElement).not.toBe(button)

    fireEvent.click(button, { detail: 1 })
    expect(screen.getByText('Press the new keys')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('cancels recording and clears the refusal on a second click on « Change »', async () => {
    renderSettings()
    const button = screen.getByRole('button', { name: 'Change: Next channel' })
    fireEvent.click(button, { detail: 1 })
    pressKey(ALT_N)

    fireEvent.click(button, { detail: 1 })
    pressKey({ key: 'n', code: 'KeyN' })
    expect(screen.getByRole('alert')).toBeTruthy()

    await act(() => {
      // jsdom does not move focus as the default action of a mouse press.
      if (fireEvent.mouseDown(button)) button.focus()
      // The button's ripple updates after the event.
      return Promise.resolve()
    })
    fireEvent.mouseUp(button)
    fireEvent.click(button, { detail: 1 })

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Alt + N')

    fireEvent.click(button, { detail: 1 })
    expect(screen.getByText('Press the new keys')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('returns focus to « Change » after a keyboard-initiated save', async () => {
    renderSettings()
    const button = screen.getByRole('button', { name: 'Change: Next channel' })
    fireEvent.click(button, { detail: 0 })

    await act(() => {
      pressKey(ALT_N)
      // Restoring focus starts the button's asynchronous focus ripple.
      return Promise.resolve()
    })

    expect(keyOf('nextRoom')).toBe('Alt + N')
    expect(document.activeElement).toBe(button)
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
    expect(keyOf('closeThread')).toBe('Alt + Shift + T')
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

/*
 * Keys as printed on the user's keyboard (Clément, 2026-11-20). Without
 * `navigator.keyboard` (Firefox, Safari, and jsdom), the row shows the
 * character the key wrote when it was recorded: `event.key`, when it is one
 * printable character and Alt was not held (Option on a Mac changes it),
 * else the US print.
 */
describe('Settings › Shortcuts without the layout of the keyboard', () => {
  it('runs where the browser gives no layout', () => {
    expect('keyboard' in navigator).toBe(false)
  })

  it('shows the letter the key wrote on an AZERTY, not its US position', () => {
    renderSettings()
    change('openSpotchat')

    // The key under the US Q writes A on an AZERTY
    pressKey({ key: 'A', code: 'KeyQ', ctrlKey: true, shiftKey: true })

    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('openSpotchat')).toBe('Ctrl + Shift + A')
  })

  it('shows the US print when Alt was held: Option changes the character', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: 'œ', code: 'KeyQ', altKey: true })

    expect(keyOf('nextRoom')).toBe('Alt + Q')
  })

  it('shows « Space » for Ctrl+Space, never a blank', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: ' ', code: 'Space', ctrlKey: true })

    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Ctrl + Space')
  })

  it('shows « ß » for the ß key of a German keyboard, never « SS »', () => {
    renderSettings()
    change('nextRoom')

    pressKey({ key: 'ß', code: 'Minus', ctrlKey: true })

    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Ctrl + ß')
  })

  it('shows the US print when the key wrote no single character', () => {
    renderSettings()
    change('nextRoom')

    // The circumflex of an AZERTY, a dead key
    pressKey({ key: 'Dead', code: 'BracketLeft', ctrlKey: true })

    expect(keyOf('nextRoom')).toBe('Ctrl + [')
  })
})
