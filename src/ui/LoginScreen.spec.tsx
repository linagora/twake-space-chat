/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { type AppConfig } from '@/app/config'
import { I18nProvider } from '@/app/i18n'
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { themed } from '@/test/renderWithTheme'

import { LoginScreen } from './LoginScreen'

jest.mock('@/app/session', () => ({ useSession: () => ({}) }))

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
