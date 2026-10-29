import { useMemo, useState, type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { AddAccountDialog } from './AddAccountDialog'
import { BackgroundAccount } from './BackgroundAccount'
import { ErrorReportingConsent } from './ErrorReportingConsent'
import { LiveUpdates } from './LiveUpdates'
import { LoginScreen } from './LoginScreen'
import { RoomsScreen } from './RoomsScreen'
import { useBackgroundNotice, showBackgroundNotice } from './backgroundNotice'
import { ChatAppProvider } from './chatAppContext'
import { setDraftAccount } from './drafts'
import { SharedLanguage } from './sharedLanguage'
import { useI18n } from './useI18n'
import { SharedTheme } from './useThemeMode'

export function App({ config }: { config: AppConfig }): ReactElement | null {
  const { state, takeOver, dismissEnded } = useSession()
  const { t } = useI18n()
  const backgroundNotice = useBackgroundNotice()
  const ready = state.status === 'ready' ? state : null
  // The account of the notice « Add it again », while its dialog is open
  const [addAgain, setAddAgain] = useState<string | null>(null)
  const { supportUrl, twakeMailUrl, publicPagesUrl, assistantCreatorId } =
    config
  // One value per account while nothing changed: a new one wakes every
  // useChatApp()
  const values = useMemo(
    () =>
      (ready?.accounts ?? []).map(account => ({
        app: account.app,
        accountKey: account.accountKey,
        userId: account.userId,
        supportUrl,
        twakeMailUrl,
        publicPagesUrl,
        assistantCreatorId,
        platform: account.platform
      })),
    [ready, supportUrl, twakeMailUrl, publicPagesUrl, assistantCreatorId]
  )
  const value = values.find(each => each.userId === ready?.activeUserId)
  // ponytail: set while rendering, before the composer reads its draft
  if (value) setDraftAccount(value.userId)

  if (state.status === 'loading') {
    return (
      <SplashLoader
        label={t('login.starting', { url: state.homeserverUrl })}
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
    <>
      {/* The other accounts keep syncing and notifying (D373) */}
      {values
        .filter(each => each !== value)
        .map(each => (
          <ChatAppProvider key={each.userId} value={each}>
            <BackgroundAccount />
          </ChatAppProvider>
        ))}
      <PaneSnackbar
        open={backgroundNotice !== null}
        autoHideDuration={8000}
        message={backgroundNotice}
        onClose={() => {
          showBackgroundNotice(null)
        }}
        data-testid="background-notice"
      />
      {/* An account the server signed out while others stay */}
      <PaneSnackbar
        open={Boolean(ready?.endedUserId)}
        autoHideDuration={10_000}
        message={t('accounts.ended', { name: ready?.endedUserId ?? '' })}
        onClose={dismissEnded}
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => {
              setAddAgain(ready?.endedUserId ?? null)
              dismissEnded()
            }}
            data-testid="account-add-again"
          >
            {t('accounts.addAgain')}
          </Button>
        }
        data-testid="account-ended"
      />
      {/* Another account on screen starts its screens again, at the path
          the switch chose */}
      <ChatAppProvider key={value.userId} value={value}>
        <LiveUpdates />
        <ErrorReportingConsent />
        <SharedTheme />
        <SharedLanguage />
        <BrowserRouter>
          <RoomsScreen />
        </BrowserRouter>
        {/* Its user id is there, so the sign-in reuses its device */}
        {addAgain ? (
          <AddAccountDialog
            initialServer={addAgain}
            onClose={() => {
              setAddAgain(null)
            }}
          />
        ) : null}
      </ChatAppProvider>
    </>
  )
}
