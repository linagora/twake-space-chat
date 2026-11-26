/** @jest-environment jsdom */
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
import { withToasts } from '@/test/withToasts'

import { AppearanceSettings } from './AppearanceSettings'
import { ChatAppProvider } from './chatAppContext'
import { saveDisplayPreferences } from './displayPreferences'

/*
 * Need of 2026-11-25 (Clément): Settings › Personalization gets a switch
 * « Pop calls out into a window » (FR « Ouvrir les appels dans une
 * fenêtre »), off by default, kept on this device with the other display
 * choices and counted as they are (`display_setting_changed`,
 * `pop_out_calls`). On, a call started or joined opens in its window of the
 * system (D618/D619). A browser that has no such window (Firefox, Safari)
 * does not show the switch: it could do nothing there.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'
const STORED = 'twake-chat.display'
const LABEL = 'Pop calls out into a window'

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
  // The choices of the device live for the page: each test starts off
  saveDisplayPreferences({ ...({ popOutCalls: false } as object) })
  localStorage.clear()
  Object.defineProperty(window, 'documentPictureInPicture', {
    configurable: true,
    value: { window: null, requestWindow: jest.fn() }
  })
})

afterEach(() => {
  localStorage.clear()
  Reflect.deleteProperty(window, 'documentPictureInPicture')
})

const renderSettings = (
  lang: 'en' | 'fr' = 'en'
): { analytics: InMemoryAnalytics } => {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang={lang}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {withToasts(<AppearanceSettings />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { analytics }
}

const popOutSwitch = (): Promise<HTMLInputElement> =>
  screen.findByRole<HTMLInputElement>('switch', { name: LABEL })

const stored = (): unknown =>
  (JSON.parse(localStorage.getItem(STORED) ?? '{}') as Record<string, unknown>)
    .popOutCalls

describe('« Pop calls out into a window » in Settings › Personalization', () => {
  it('offers the switch, off on a device that never chose', async () => {
    renderSettings()

    expect((await popOutSwitch()).checked).toBe(false)
  })

  it('is named « Ouvrir les appels dans une fenêtre » in French', async () => {
    renderSettings('fr')

    expect(
      await screen.findByRole('switch', {
        name: 'Ouvrir les appels dans une fenêtre'
      })
    ).toBeTruthy()
  })

  it('keeps « on » on this device, with the other display choices, and counts it', async () => {
    const { analytics } = renderSettings()

    fireEvent.click(await popOutSwitch())

    await waitFor(async () => {
      expect((await popOutSwitch()).checked).toBe(true)
    })
    expect(stored()).toBe(true)
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'pop_out_calls',
      value: 'true',
      input: 'pointer'
    })
  })

  it('turns back off, kept and counted too', async () => {
    saveDisplayPreferences({ ...({ popOutCalls: true } as object) })
    const { analytics } = renderSettings()
    expect((await popOutSwitch()).checked).toBe(true)

    fireEvent.click(await popOutSwitch())

    await waitFor(async () => {
      expect((await popOutSwitch()).checked).toBe(false)
    })
    expect(stored()).toBe(false)
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'pop_out_calls',
      value: 'false',
      input: 'pointer'
    })
  })

  it('is not offered by a browser that cannot pop a call out (Firefox, Safari)', async () => {
    Reflect.deleteProperty(window, 'documentPictureInPicture')
    renderSettings()

    // The page is drawn: another choice of the same screen is there
    await screen.findByRole('radiogroup', { name: 'Markdown preview' })
    expect(screen.queryByRole('switch', { name: LABEL })).toBeNull()
  })
})
