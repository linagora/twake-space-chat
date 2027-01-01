import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { reloadPage } from '@/app/reloadPage'
import { useSession } from '@/app/session'
import { isTeamsTab } from '@/app/teamsTab'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { ContactLink } from './ContactLink'
import { describeError } from './describeError'
import { LanguageWithoutAccount } from './languageWithoutAccount'
import { type Translate, useI18n } from './useI18n'

function describeSignInError(t: Translate, error: string): string {
  const [code, detail] = error.split(':')
  switch (code) {
    case 'session-ended':
      return t('login.sessionEnded')
    case 'sign-in-rejected':
      return t('login.rejected')
    case 'rate-limited':
      return t('login.rateLimited', { seconds: detail })
    case 'teams-app-refused':
      return t('login.teamsAppRefused', { appId: detail })
    case 'teams-app-unnamed':
      return t('login.teamsAppUnnamed')
    default:
      return t('login.failed', { reason: describeError(t, error) })
  }
}

export function LoginScreen({
  config,
  error
}: {
  config: AppConfig
  error: string | null
}): ReactElement {
  const { t } = useI18n()
  const { signIn } = useSession()
  const isInTeams = isTeamsTab()
  // Teams shows a tab without the browser's reload button
  const canReload = isInTeams && error === 'chat_start_failed'

  return (
    <CenteredState
      title={t('login.title')}
      text={t('login.subtitle')}
      isPage
      data-testid="login"
    >
      {error ? (
        <Typography variant="body2" color="error" role="alert">
          {describeSignInError(t, error)}
        </Typography>
      ) : null}
      {canReload ? (
        <Button
          variant="contained"
          size="large"
          onClick={reloadPage}
          data-testid="login-reload"
        >
          {t('crash.reload')}
        </Button>
      ) : null}
      <Button
        variant={canReload ? 'text' : 'contained'}
        size="large"
        onClick={signIn}
        data-testid="sign-in"
      >
        {t('login.button')}
      </Button>
      {isInTeams ? (
        <LanguageWithoutAccount />
      ) : (
        <Typography variant="caption" color="text.secondary">
          {t('login.homeserver', { url: config.homeserverUrl })}
        </Typography>
      )}
      {isInTeams && config.supportUrl ? (
        <>
          <Typography variant="body2" color="text.secondary">
            {t('login.noAccount')}
          </Typography>
          <ContactLink url={config.supportUrl} />
        </>
      ) : null}
    </CenteredState>
  )
}
