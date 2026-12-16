/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { type ReactNode } from 'react'

import {
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { composerArm } from '@/domain/composerArm'
import { STORAGE_KEYS } from '@/domain/extensions'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { AnalyticsConsentBar, PageViews } from './AnalyticsConsentBar'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-25 (Clément): the options chosen in Settings ›
 * Personalization before the analytics existed are unknown; product wants
 * « at time T, X browsers have option A ». Each browser tells its options
 * once per ISO week (`settings_snapshot`), only after a yes, anonymously
 * (D805): the week it last told is kept on the device, nothing else.
 */

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
let mockPath = '/rooms/!a:hs'
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: mockPath, search: '', key: 'k' })
}))

const WEEK_KEY = 'twake-chat.analytics-snapshot'
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

type Sent = Record<string, unknown> & { name: string }

let isStandalone = false

beforeAll(() => {
  // jsdom has none; the consent bar measures itself with one
  global.ResizeObserver = class {
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: query.includes('display-mode: standalone') && isStandalone,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    get: () => CHROME_MAC
  })
  // The choices of this device, made before the analytics existed
  localStorage.setItem(
    STORAGE_KEYS.display,
    JSON.stringify({
      clock: '24h',
      density: 'compact',
      roomOrder: 'sections',
      textSize: 'large',
      bubbleAlign: 'left',
      language: 'fr',
      statusPreset: 'away',
      wallpaper: 'none',
      seenStyle: 'names',
      grayscale: true,
      highContrast: false,
      markdownPreview: true
    })
  )
})

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1024
  })
  Object.defineProperty(window.screen, 'width', {
    configurable: true,
    value: 1440
  })
  mockPath = '/rooms/!a:hs'
  window.history.pushState({}, '', '/rooms/a')
  isStandalone = false
  localStorage.removeItem(WEEK_KEY)
  localStorage.setItem('mui-mode', 'dark')
  // A Wednesday: ISO week 48 of 2026. The clock still runs, for the queries
  jest.useFakeTimers({
    now: new Date('2026-11-25T12:00:00Z'),
    advanceTimers: true
  })
})

afterEach(() => {
  cleanup()
  jest.useRealTimers()
  jest.restoreAllMocks()
})

function renderTracked(
  consent: boolean | null,
  ui: ReactNode = null
): { named: (name: string) => Sent[] } {
  const repository = new InMemoryChatRepository({})
  // The choices kept in the account data, on every device
  repository.autoplay = false
  repository.composerStyle = 'compact'
  repository.autoTranslate = 'translate-french'
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    consentStore: {
      read: () => Promise.resolve(consent),
      write: () => Promise.resolve()
    }
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <SpaceOverlayProvider overlay={null}>
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:hs', userId: '@a:hs' }}
          >
            <PageViews />
            {ui}
          </ChatAppProvider>
        </QueryClientProvider>
      </SpaceOverlayProvider>
    </TwakeMuiThemeProvider>
  )
  const named = (name: string): Sent[] =>
    analytics.events
      .filter(event => event.name === name)
      .map((event): Sent => ({ ...event }))
  return { named }
}

/** Lets the queries of the account data and of the consent answer. */
const settle = (): Promise<void> =>
  act(
    () =>
      new Promise<void>(resolve => {
        setTimeout(resolve, 100)
      })
  )

describe('the weekly settings snapshot', () => {
  it('keeps the week it was told in the storage keys of the app', () => {
    expect(Object.values(STORAGE_KEYS)).toContain(WEEK_KEY)
  })

  it('tells the options of this browser once consent is given', async () => {
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    expect(named('settings_snapshot')[0]).toEqual({
      name: 'settings_snapshot',
      themeMode: 'dark',
      language: 'fr',
      density: 'compact',
      roomOrder: 'sections',
      wallpaper: 'none',
      seenStyle: 'names',
      markdownPreview: true,
      textSize: 'large',
      highContrast: 'off',
      grayscale: true,
      bubbleAlign: 'left',
      clock: '24h',
      // Never stored on this device: the default of D821, off
      popOutCalls: false,
      isAutoplay: false,
      composerStyle: 'compact',
      composerArm: composerArm('@a:hs'),
      autoTranslate: 'translate-french',
      browser: 'chrome',
      os: 'mac',
      isInstalled: false,
      isEmbedded: false,
      // Without the session of the accounts on screen, the one of the app
      accountCount: 1,
      // The window and the screen of the test, in coarse buckets
      viewport: '769-1279',
      screen: '1280-1679'
    })
  })

  it('keeps the week told on the device', async () => {
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    expect(localStorage.getItem(WEEK_KEY)).toBe('2026-W48')
  })

  it('tells it once, however long the page stays open', async () => {
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    await settle()

    expect(named('settings_snapshot')).toHaveLength(1)
  })

  it('tells nothing again in the same week', async () => {
    localStorage.setItem(WEEK_KEY, '2026-W48')
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('session_started')).toHaveLength(1)
    })
    await settle()

    expect(named('settings_snapshot')).toEqual([])
  })

  it('tells it again in a new week', async () => {
    localStorage.setItem(WEEK_KEY, '2026-W47')
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    expect(localStorage.getItem(WEEK_KEY)).toBe('2026-W48')
  })

  it('tells nothing, and keeps nothing, after a no', async () => {
    const { named } = renderTracked(false)
    await settle()

    expect(named('settings_snapshot')).toEqual([])
    expect(localStorage.getItem(WEEK_KEY)).toBeNull()
  })

  it('tells nothing, and keeps nothing, before the user answered', async () => {
    const { named } = renderTracked(null)
    await settle()

    expect(named('settings_snapshot')).toEqual([])
    expect(localStorage.getItem(WEEK_KEY)).toBeNull()
  })

  it('tells it as soon as the user accepts on the consent bar', async () => {
    const { named } = renderTracked(null, <AnalyticsConsentBar />)
    const accept = await screen.findByRole('button', {
      name: 'analytics.accept'
    })
    expect(named('settings_snapshot')).toEqual([])

    fireEvent.click(accept)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
  })

  it('says the app is installed when it runs in its own window', async () => {
    isStandalone = true
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    expect(named('settings_snapshot')[0]?.isInstalled).toBe(true)
  })

  it('says the app runs in the frame of Twake Space', async () => {
    mockPath = '/embed/rooms/!a:hs'
    window.history.pushState({}, '', '/embed/rooms/a')
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('settings_snapshot')).toHaveLength(1)
    })
    expect(named('settings_snapshot')[0]?.isEmbedded).toBe(true)
  })

  it('tells nothing when the storage is blocked: it could not keep the week', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const { named } = renderTracked(true)

    await waitFor(() => {
      expect(named('session_started')).toHaveLength(1)
    })
    await settle()

    expect(named('settings_snapshot')).toEqual([])
  })
})
