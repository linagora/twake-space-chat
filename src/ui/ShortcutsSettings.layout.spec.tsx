/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import type { ShortcutAction } from '@/domain/shortcuts'

/*
 * Keys as printed on the user's keyboard (Clément, 2026-11-20): where the
 * browser gives the layout of the keyboard (`navigator.keyboard
 * .getLayoutMap()`, Chromium), every key reads as the character the layout
 * puts on it, in Settings › Shortcuts and in Help › Keyboard shortcuts. The
 * layout is read once and kept. A key the browser takes is refused after the
 * character it prints, not its position.
 *
 * The layout is there before the app loads, as in the browser: the modules
 * are imported after it. jsdom reports no Mac: Ctrl is the modifier here.
 */

// An AZERTY: A and Q, Z and W swap places; the arrows are not listed
const AZERTY = new Map([
  ['KeyQ', 'a'],
  ['KeyA', 'q'],
  ['KeyZ', 'w'],
  ['KeyW', 'z'],
  ['KeyK', 'k'],
  ['KeyT', 't'],
  ['KeyN', 'n']
])
let layoutReads = 0
// A plain function: the config resets jest.fn mocks before each test
Object.defineProperty(navigator, 'keyboard', {
  configurable: true,
  value: {
    getLayoutMap: () => {
      layoutReads += 1
      return Promise.resolve(AZERTY)
    }
  }
})

// Imported once the layout is there (static imports would run before it)
const loading = Promise.all([
  import('./ShortcutsSettings'),
  import('./ShortcutsDialog'),
  import('./shortcutPreferences'),
  import('@/app/i18n'),
  import('@/domain/shortcuts'),
  import('@/test/renderInChatApp'),
  import('@/test/renderWithTheme'),
  import('@/test/fakes/InMemoryChatRepository')
])
let loaded: Awaited<typeof loading>
beforeAll(async () => {
  loaded = await loading
})
const actions = (): readonly ShortcutAction[] => loaded[4].SHORTCUT_ACTIONS

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/settings/shortcuts', search: '', key: 'k' })
}))

function renderSettings(): void {
  const [{ ShortcutsSettings }, , , { I18nProvider }, , chatApp, , fakes] =
    loaded
  chatApp.stubMediaBrowser()
  chatApp.renderInChatApp(
    <I18nProvider lang="en">
      <ShortcutsSettings />
    </I18nProvider>,
    new fakes.InMemoryChatRepository({})
  )
}

function renderHelp(): void {
  const [, { ShortcutsDialog }, , { I18nProvider }, , , { renderWithTheme }] =
    loaded
  renderWithTheme(
    <I18nProvider lang="en">
      <ShortcutsDialog onClose={() => undefined} />
    </I18nProvider>
  )
}

const keyOf = (action: ShortcutAction): string | undefined =>
  screen.getByTestId(`shortcut-${action}`).querySelector('kbd')?.textContent
const keysOfRows = (): (string | undefined)[] => actions().map(keyOf)
const keysOfHelp = (): string[] =>
  [...screen.getByTestId('shortcuts-list').querySelectorAll('kbd')].map(
    kbd => kbd.textContent
  )

/** Spotchat on the key under the US Q, « open thread » under the US A. */
const chooseKeysUnderAAndQ = (): void => {
  act(() => {
    loaded[2].saveShortcut('openSpotchat', {
      code: 'KeyQ',
      mod: true,
      alt: false,
      shift: false
    })
    loaded[2].saveShortcut('openThread', {
      code: 'KeyA',
      mod: false,
      alt: true,
      shift: false
    })
  })
}

// What the layout prints: A under the US Q, Q under the US A, Z under the US W
const ON_AZERTY = ['Ctrl + A', 'Alt + ↑', 'Alt + ↓', 'Alt + Q', 'Alt + Z']

afterEach(() => {
  act(() => {
    actions().forEach(action => {
      loaded[2].resetShortcut(action)
    })
  })
  localStorage.clear()
})

describe('the keys on the layout of the keyboard', () => {
  it('shows every row of Settings › Shortcuts as the keyboard prints it', async () => {
    chooseKeysUnderAAndQ()

    renderSettings()

    await waitFor(() => {
      expect(keysOfRows()).toEqual(ON_AZERTY)
    })
  })

  it('shows the keys of the actions in Help › Keyboard shortcuts as the keyboard prints them', async () => {
    chooseKeysUnderAAndQ()

    renderHelp()

    await waitFor(() => {
      expect(keysOfHelp().slice(0, 5)).toEqual(ON_AZERTY)
    })
  })

  it('refuses the key that prints Q (the ⌘Q of the browser), and takes the key that prints A', async () => {
    renderSettings()
    await waitFor(() => {
      expect(keyOf('closeThread')).toBe('Alt + Z')
    })
    fireEvent.click(screen.getByTestId('shortcut-change-nextRoom'))

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'q',
      code: 'KeyA',
      ctrlKey: true
    })
    expect(screen.getByTestId('shortcut-error').textContent).toBeTruthy()

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'a',
      code: 'KeyQ',
      ctrlKey: true
    })
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Ctrl + A')
  })

  it('reads the layout once, and keeps it', async () => {
    renderSettings()
    renderHelp()

    await waitFor(() => {
      expect(keysOfHelp()[4]).toBe('Alt + Z')
    })
    expect(layoutReads).toBe(1)
  })
})
