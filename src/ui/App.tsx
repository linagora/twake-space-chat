import { type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Button, CircularProgress } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { ErrorReportingConsent } from './ErrorReportingConsent'
import { LiveUpdates } from './LiveUpdates'
import { LoginScreen } from './LoginScreen'
import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { SharedLanguage } from './sharedLanguage'
import { useI18n } from './useI18n'
import { SharedTheme } from './useThemeMode'

export function App({ config }: { config: AppConfig }): ReactElement {
  const { state, takeOver } = useSession()
  const { t } = useI18n()

  if (state.status === 'loading') {
    return (
      <CenteredState
        visual={<CircularProgress aria-hidden />}
        text={t('login.starting', { url: state.homeserverUrl })}
        isPage
        data-testid="starting"
      />
    )
  }
  if (state.status === 'other-tab') {
    return (
      <CenteredState
        title={t('session.otherTabTitle')}
        text={t('session.otherTab')}
        isPage
        data-testid="other-tab"
      >
        <Button variant="contained" onClick={takeOver}>
          {t('session.takeOver')}
        </Button>
      </CenteredState>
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
        userId: state.userId,
        twakeSpaceUrl: config.twakeSpaceUrl,
        supportUrl: config.supportUrl,
        twakeMailUrl: config.twakeMailUrl,
        platform: state.platform
      }}
    >
      <LiveUpdates />
      <ErrorReportingConsent />
      <SharedTheme />
      <SharedLanguage />
      <BrowserRouter>
        <RoomsScreen />
      </BrowserRouter>
    </ChatAppProvider>
  )
}
