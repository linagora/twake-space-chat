import { type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Box, CircularProgress, Typography } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'

import { LiveUpdates } from './LiveUpdates'
import { LoginScreen } from './LoginScreen'
import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { useI18n } from './useI18n'

export function App({ config }: { config: AppConfig }): ReactElement {
  const { state } = useSession()
  const { t } = useI18n()

  if (state.status === 'loading') {
    return (
      <Box
        role="status"
        sx={{ height: '100%', display: 'grid', placeItems: 'center', gap: 2 }}
      >
        <Box sx={{ textAlign: 'center' }}>
          <CircularProgress />
          <Typography sx={{ mt: 2 }}>
            {t('login.starting', { url: state.homeserverUrl })}
          </Typography>
        </Box>
      </Box>
    )
  }
  if (state.status === 'signed-out') {
    return <LoginScreen config={config} error={state.error} />
  }
  return (
    <ChatAppProvider
      value={{
        app: state.app,
        accountKey: state.accountKey,
        userId: state.userId
      }}
    >
      <LiveUpdates />
      <BrowserRouter>
        <RoomsScreen />
      </BrowserRouter>
    </ChatAppProvider>
  )
}
