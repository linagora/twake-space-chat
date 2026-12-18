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

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'

const shippedMetas = (): HTMLMetaElement[] => {
  const page = new DOMParser().parseFromString(
    readFileSync(join(__dirname, '../../public/index.html'), 'utf8'),
    'text/html'
  )
  return [...page.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
}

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

const pageColours = (): string[] =>
  [...document.head.querySelectorAll('meta[name="theme-color"]')].map(meta =>
    (meta.getAttribute('content') ?? '').toLowerCase()
  )

beforeAll(() => {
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
  document.head.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
    meta.remove()
  })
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
          <SharedTheme />
          <AppearanceSettings />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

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
