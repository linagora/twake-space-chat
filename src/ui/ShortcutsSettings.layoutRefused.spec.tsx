/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

/*
 * Keys as printed on the user's keyboard (Clément, 2026-11-20), where the
 * browser refuses the layout: Chromium rejects `getLayoutMap()` in a frame
 * without the `keyboard-map` permission, and Chat runs framed in Twake
 * Space. The keys then read as without a layout: the character recorded at
 * « Change », else the US print, and the screen stays usable.
 */

Object.defineProperty(navigator, 'keyboard', {
  configurable: true,
  value: {
    getLayoutMap: () =>
      Promise.reject(new DOMException('no keyboard-map', 'SecurityError'))
  }
})

// Imported once the browser is set (static imports would run before it)
const loading = Promise.all([
  import('./ShortcutsSettings'),
  import('@/app/i18n'),
  import('@/test/renderInChatApp'),
  import('@/test/fakes/InMemoryChatRepository')
])
let loaded: Awaited<typeof loading>
beforeAll(async () => {
  loaded = await loading
})

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/settings/shortcuts', search: '', key: 'k' })
}))

it('reads the keys as recorded, else as on a US keyboard, when the browser refuses the layout', async () => {
  const [{ ShortcutsSettings }, { I18nProvider }, chatApp, fakes] = loaded
  chatApp.stubMediaBrowser()
  chatApp.renderInChatApp(
    <I18nProvider lang="en">
      <ShortcutsSettings />
    </I18nProvider>,
    new fakes.InMemoryChatRepository({})
  )
  // The refusal comes in
  await act(async () => {
    await Promise.resolve()
  })
  const keyOf = (action: string): string | undefined =>
    screen.getByTestId(`shortcut-${action}`).querySelector('kbd')?.textContent

  fireEvent.click(screen.getByTestId('shortcut-change-openSpotchat'))
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'A',
    code: 'KeyQ',
    ctrlKey: true,
    shiftKey: true
  })

  expect(keyOf('openSpotchat')).toBe('Ctrl + Shift + A')
  expect(keyOf('closeThread')).toBe('Alt + Shift + T')
})
