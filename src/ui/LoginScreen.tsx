import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { describeError } from './describeError'
import { useI18n } from './useI18n'

export function LoginScreen({
  config,
  error
}: {
  config: AppConfig
  error: string | null
}): ReactElement {
  const { t } = useI18n()
  const { signIn } = useSession()

  return (
    <CenteredState
      title={t('login.title')}
      text={t('login.subtitle')}
      isPage
      data-testid="login"
    >
      {error ? (
        <Typography variant="body2" color="error" role="alert">
          {error === 'session-ended'
            ? t('login.sessionEnded')
            : error === 'sign-in-rejected'
              ? t('login.rejected')
              : error.startsWith('rate-limited:')
                ? t('login.rateLimited', { seconds: error.split(':')[1] })
                : t('login.failed', { reason: describeError(t, error) })}
        </Typography>
      ) : null}
      <Button
        variant="contained"
        size="large"
        onClick={signIn}
        data-testid="sign-in"
      >
        {t('login.button')}
      </Button>
      <Typography variant="caption" color="text.secondary">
        {t('login.homeserver', { url: config.homeserverUrl })}
      </Typography>
    </CenteredState>
  )
}
