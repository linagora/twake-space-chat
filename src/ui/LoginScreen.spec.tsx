/** @jest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { type AppConfig } from '@/app/config'
import { I18nProvider } from '@/app/i18n'
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { reloadPage } from '@/app/reloadPage'
import { STORAGE_KEYS } from '@/domain/extensions'
import { themed } from '@/test/renderWithTheme'

import { LoginScreen } from './LoginScreen'
import {
  readDisplayPreferences,
  saveDisplayPreferences
} from './displayPreferences'

jest.mock('@/app/session', () => ({ useSession: () => ({}) }))
jest.mock('@/app/reloadPage', () => ({ reloadPage: jest.fn() }))
let mockIsTeamsTab = false
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))

async function explain(
  error: string,
  lang: SupportedLanguage = 'en'
): Promise<string | null> {
  const config = { homeserverUrl: 'https://hs.test' } as AppConfig
  render(
    themed(
      <I18nProvider lang={lang}>
        <LoginScreen config={config} error={error} />
      </I18nProvider>
    )
  )
  return (await screen.findByRole('alert')).textContent
}

describe('why a sign-in failed', () => {
  it.each([
    ['session-ended', /session has ended/],
    ['sign-in-rejected', /Sign in again in this tab/],
    ['rate-limited:12', /Try again in 12 seconds/],
    ['config_timeout', /^Sign-in failed: /]
  ])('is said for %s', async (error, text) => {
    expect(await explain(error)).toMatch(text)
  })

  it.each(SUPPORTED_LANGUAGES)(
    'names the app of Teams the deployment does not allow, and the setting it lacks, in %s',
    async lang => {
      const said = await explain('teams-app-refused:0b1c-another', lang)

      expect(said).toContain('0b1c-another')
      expect(said).toContain('TEAMS_APP_IDS')
    }
  )

  it.each(SUPPORTED_LANGUAGES)(
    'names the setting to check when Teams does not name the app, in %s',
    async lang => {
      expect(await explain('teams-app-unnamed', lang)).toContain(
        'TEAMS_APP_IDS'
      )
    }
  )
})

describe('a chat that did not start', () => {
  afterEach(() => {
    mockIsTeamsTab = false
  })

  it('reloads from a tab of Teams, which has no reload button of a browser', async () => {
    mockIsTeamsTab = true
    await explain('chat_start_failed')

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))

    expect(reloadPage).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('sign-in')).toBeTruthy()
  })

  it('leaves the reload to the browser outside Teams', async () => {
    await explain('chat_start_failed')

    expect(screen.queryByRole('button', { name: 'Reload' })).toBe(null)
  })

  it('offers no reload where another sign-in is what helps', async () => {
    mockIsTeamsTab = true
    await explain('session-ended')

    expect(screen.queryByRole('button', { name: 'Reload' })).toBe(null)
  })
})

describe('a person without an account', () => {
  const SUPPORT = 'https://support.test/chat'

  function showContact(supportUrl: string | null): HTMLElement | null {
    const config = { homeserverUrl: 'https://hs.test', supportUrl } as AppConfig
    render(
      themed(
        <I18nProvider lang="en">
          <LoginScreen config={config} error={null} />
        </I18nProvider>
      )
    )
    return screen.queryByRole('link')
  }

  afterEach(() => {
    mockIsTeamsTab = false
  })

  it('finds in a tab of Teams whom to ask', () => {
    mockIsTeamsTab = true

    expect(showContact(SUPPORT)?.getAttribute('href')).toBe(SUPPORT)
    expect(screen.getByText(/Ask your administrator/)).toBeTruthy()
  })

  it('has no link where the deployment names no support page', () => {
    mockIsTeamsTab = true

    expect(showContact(null)).toBe(null)
  })

  it('has none outside Teams', () => {
    expect(showContact(SUPPORT)).toBe(null)
  })

  it('reads the address of the server outside Teams alone', () => {
    showContact(SUPPORT)
    expect(screen.queryByText(/hs\.test/)).toBeTruthy()

    cleanup()
    mockIsTeamsTab = true
    showContact(SUPPORT)
    expect(screen.queryByText(/hs\.test/)).toBe(null)
  })
})

describe('the language that the settings of the last account set', () => {
  const show = (): void => {
    const config = { homeserverUrl: 'https://hs.test' } as AppConfig
    render(
      themed(
        <I18nProvider lang="en">
          <LoginScreen config={config} error={null} />
        </I18nProvider>
      )
    )
  }

  beforeEach(() => {
    saveDisplayPreferences({ language: 'de' })
    localStorage.setItem(STORAGE_KEYS.localLanguage, 'auto')
  })
  afterEach(() => {
    mockIsTeamsTab = false
    saveDisplayPreferences({ language: 'auto' })
    localStorage.clear()
  })

  it('goes with the account in a tab of Teams', () => {
    mockIsTeamsTab = true
    show()

    expect(readDisplayPreferences().language).toBe('auto')
  })

  it('stays outside Teams', () => {
    show()

    expect(readDisplayPreferences().language).toBe('de')
  })
})
