import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'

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
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2
      }}
    >
      <Box sx={{ maxWidth: 420, textAlign: 'center' }} data-testid="login">
        <Typography variant="h4" component="h1" gutterBottom>
          {t('login.title')}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          {t('login.subtitle')}
        </Typography>
        {error ? (
          <Typography color="error" role="alert" sx={{ mb: 2 }}>
            {t('login.failed', { reason: error })}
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
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          sx={{ mt: 2 }}
        >
          {t('login.homeserver', { url: config.homeserverUrl })}
        </Typography>
      </Box>
    </Box>
  )
}
