/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { useI18n } from '@/ui/useI18n'

import { I18nProvider } from './i18n'
import { type SupportedLanguage } from './languages'

let mockIsTeamsTab = true
jest.mock('./teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))

function Words(): ReactElement {
  const { t } = useI18n()
  return (
    <ul>
      <li>{t('call.start')}</li>
      <li>{t('call.joinTitle')}</li>
      <li>{t('meeting.join')}</li>
    </ul>
  )
}

async function wordsIn(lang: SupportedLanguage): Promise<string[]> {
  render(
    <I18nProvider lang={lang}>
      <Words />
    </I18nProvider>
  )
  const items = await screen.findAllByRole('listitem')
  return items.map(item => item.textContent)
}

describe('the words of a tab of Teams', () => {
  beforeEach(() => {
    mockIsTeamsTab = true
  })

  it('tell our calls from those of Teams, and what leaves it', async () => {
    expect(await wordsIn('en')).toEqual([
      'Start a Twake Chat call',
      'Join the call',
      'Join outside Teams'
    ])
  })

  it('are in the language of the user', async () => {
    expect(await wordsIn('fr')).toEqual([
      'Démarrer un appel Twake Chat',
      'Rejoindre l’appel',
      'Rejoindre hors de Teams'
    ])
  })

  it('stay in the tab', async () => {
    mockIsTeamsTab = false

    expect(await wordsIn('en')).toEqual([
      'Start a call',
      'Join the call',
      'Join'
    ])
  })
})
