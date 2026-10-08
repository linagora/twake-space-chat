import { useMemo, type ReactElement } from 'react'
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

export function App({ config }: { config: AppConfig }): ReactElement | null {
  const { state, takeOver } = useSession()
  const { t } = useI18n()
  const ready = state.status === 'ready' ? state : null
  const { supportUrl, twakeMailUrl, publicPagesUrl, assistantCreatorId } =
    config
  // One value while nothing changed: a new one wakes every useChatApp()
  const value = useMemo(
    () =>
      ready && {
        app: ready.app,
        accountKey: ready.accountKey,
        userId: ready.userId,
        supportUrl,
        twakeMailUrl,
        publicPagesUrl,
        assistantCreatorId,
        platform: ready.platform
      },
    [ready, supportUrl, twakeMailUrl, publicPagesUrl, assistantCreatorId]
  )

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
  if (!value) return null
  return (
    <ChatAppProvider value={value}>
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
