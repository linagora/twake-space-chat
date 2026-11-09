/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { AppearanceSettings } from './AppearanceSettings'
import { ChatAppProvider } from './chatAppContext'
import { SharedTheme } from './useThemeMode'

/*
 * The bar of the browser takes the colour of the theme chosen in the app
 * (Emil skills audit, touch, Dxxx): Settings › Appearance › Dark, then
 * Light, and every `theme-color` meta of the page follows, not only the
 * scheme of the system that their `media` names.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'

/** The `theme-color` metas of public/index.html, as the page ships them. */
const shippedMetas = (): HTMLMetaElement[] => {
  const page = new DOMParser().parseFromString(
    readFileSync(join(__dirname, '../../public/index.html'), 'utf8'),
    'text/html'
  )
  return [...page.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
}

/** The colour public/index.html gives to one scheme of the system. */
const shippedColourOf = (scheme: 'light' | 'dark'): string => {
  const meta = shippedMetas().find(candidate =>
    (candidate.getAttribute('media') ?? '').includes(
      `prefers-color-scheme: ${scheme}`
    )
  )
  const colour = meta?.getAttribute('content')
  if (!colour) throw new Error(`no theme-color for ${scheme} in index.html`)
  return colour.toLowerCase()
}

/** What the bar of the browser would read: every theme-color of the page. */
const pageColours = (): string[] =>
  [...document.head.querySelectorAll('meta[name="theme-color"]')].map(meta =>
    (meta.getAttribute('content') ?? '').toLowerCase()
  )

beforeAll(() => {
  // jsdom has no media queries: none matches
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

beforeEach(() => {
  localStorage.clear()
  document.head
    .querySelectorAll('meta[name="theme-color"]')
    .forEach(meta => meta.remove())
  for (const meta of shippedMetas())
    document.head.append(document.importNode(meta, true))
})

const renderSettings = (): void => {
  const repository = new InMemoryChatRepository({})
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {/* Mounted beside the screens, as App does */}
          <SharedTheme />
          <AppearanceSettings />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

// The whole Appearance screen mounts slowly while the full suite loads the
// machine: past the 5 s of Jest there (PR #1122), a few seconds alone
const WHOLE_SCREEN_TIMEOUT_MS = 30_000

const choose = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole('radio', { name }))
}

describe('the colour of the bar of the browser', () => {
  it(
    'turns every theme-color meta dark when Dark theme is chosen, then light when Light theme is',
    async () => {
      const dark = shippedColourOf('dark')
      const light = shippedColourOf('light')
      renderSettings()

      await choose('Dark theme')
      await waitFor(() => {
        expect(pageColours()).toEqual(pageColours().map(() => dark))
      })
      expect(pageColours().length).toBeGreaterThan(0)

      await choose('Light theme')
      await waitFor(() => {
        expect(pageColours()).toEqual(pageColours().map(() => light))
      })
      expect(pageColours().length).toBeGreaterThan(0)
    },
    WHOLE_SCREEN_TIMEOUT_MS
  )

  it(
    'gives the bar back to the system when Theme of the system is chosen',
    async () => {
      renderSettings()

      await choose('Dark theme')
      await waitFor(() => {
        expect(pageColours()).not.toContain(shippedColourOf('light'))
      })

      await choose('Theme of the system')
      // Each scheme of the system shows its own colour again
      await waitFor(() => {
        expect(pageColours()).toEqual(
          expect.arrayContaining([
            shippedColourOf('light'),
            shippedColourOf('dark')
          ])
        )
      })
    },
    WHOLE_SCREEN_TIMEOUT_MS
  )
})
