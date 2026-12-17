/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import type { ShortcutAction } from '@/domain/shortcuts'

const AZERTY = new Map([
  ['KeyQ', 'a'],
  ['KeyA', 'q'],
  ['KeyZ', 'w'],
  ['KeyW', 'z'],
  ['KeyK', 'k'],
  ['KeyT', 't'],
  ['KeyN', 'n'],
  ['Semicolon', 'm']
])
let layoutReads = 0
Object.defineProperty(navigator, 'keyboard', {
  configurable: true,
  value: {
    getLayoutMap: () => {
      layoutReads += 1
      return Promise.resolve(AZERTY)
    }
  }
})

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

const chooseKeysUnderAAndQ = (): void => {
  act(() => {
    loaded[2].saveShortcut('openSpotchat', {
      code: 'KeyQ',
      mod: false,
      alt: true,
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

const ON_AZERTY = [
  'Alt + A',
  'Alt + ↑',
  'Alt + ↓',
  'Alt + Q',
  'Alt + Shift + T'
]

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

  it('refuses the key that prints Q (the ⌘Q of the browser) and the key that prints A (select all)', async () => {
    chooseKeysUnderAAndQ()
    renderSettings()
    await waitFor(() => {
      expect(keyOf('openSpotchat')).toBe('Alt + A')
    })
    fireEvent.click(screen.getByTestId('shortcut-change-nextRoom'))

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'q',
      code: 'KeyA',
      ctrlKey: true
    })
    const refusedQ = screen.getByTestId('shortcut-error').textContent
    expect(refusedQ).toBeTruthy()
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'a',
      code: 'KeyQ',
      ctrlKey: true
    })
    expect(screen.getByTestId('shortcut-error').textContent).toBe(refusedQ)

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'm',
      code: 'Semicolon',
      ctrlKey: true
    })
    expect(screen.queryByTestId('shortcut-error')).toBeNull()
    expect(keyOf('nextRoom')).toBe('Ctrl + M')
  })

  it('reads the layout once, and keeps it', async () => {
    chooseKeysUnderAAndQ()
    renderSettings()
    renderHelp()

    await waitFor(() => {
      expect(keysOfHelp()[0]).toBe('Alt + A')
    })
    expect(layoutReads).toBe(1)
  })
})
