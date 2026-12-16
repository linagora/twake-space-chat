import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { INTENTS_PATH } from '@/app/embedSignIn'
import { useSession } from '@/app/session'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { AddAccountDialog } from './AddAccountDialog'
import { BackgroundAccount } from './BackgroundAccount'
import { LiveUpdates } from './LiveUpdates'
import { LoginScreen } from './LoginScreen'
import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { setDraftAccount } from './drafts'
import { IntentsPage } from './lazyPanels'
import { SharedLanguage } from './sharedLanguage'
import { ToastHost, showToast } from './toasts'
import { useI18n } from './useI18n'
import { SharedTheme } from './useThemeMode'

export function App({ config }: { config: AppConfig }): ReactElement | null {
  const { state, takeOver, dismissEnded } = useSession()
  const { t } = useI18n()
  const ready = state.status === 'ready' ? state : null
  // The account of the notice « Add it again », while its dialog is open
  const [addAgain, setAddAgain] = useState<string | null>(null)
  const {
    supportUrl,
    twakeMailUrl,
    twakeCalendarUrl,
    twakeTasksUrl,
    twakeDriveUrl,
    releaseNotesRoom,
    publicPagesUrl,
    assistantCreatorId
  } = config
  // One value per account while nothing changed: a new one wakes every
  // useChatApp()
  const values = useMemo(
    () =>
      (ready?.accounts ?? []).map(account => ({
        app: account.app,
        accountKey: account.accountKey,
        userId: account.userId,
        homeserverUrl: account.homeserverUrl,
        supportUrl,
        twakeMailUrl,
        twakeCalendarUrl,
        twakeTasksUrl,
        twakeDriveUrl,
        releaseNotesRoom,
        publicPagesUrl,
        assistantCreatorId,
        platform: account.platform,
        isSupervised: account.isSupervised === true
      })),
    [
      ready,
      supportUrl,
      twakeMailUrl,
      twakeCalendarUrl,
      twakeTasksUrl,
      twakeDriveUrl,
      releaseNotesRoom,
      publicPagesUrl,
      assistantCreatorId
    ]
  )
  const value = values.find(each => each.userId === ready?.activeUserId)
  useAccountEndedToast(ready?.endedUserId ?? null, dismissEnded, setAddAgain)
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
        <Button
          variant="contained"
          data-testid="other-tab-take-over"
          onClick={takeOver}
        >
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
      <ToastHost />
      {/* Another account on screen starts its screens again, at the path
          the switch chose */}
      <ChatAppProvider key={value.userId} value={value}>
        <LiveUpdates />
        <SharedTheme />
        <SharedLanguage />
        <BrowserRouter>
          <Screen />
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

/**
 * What the page shows: the intents Twake Mail frames (`/intents`) have no
 * frame of Chat around them, every other path is the rooms screen.
 */
function Screen(): ReactElement {
  return window.location.pathname === INTENTS_PATH ? (
    <IntentsPage />
  ) : (
    <RoomsScreen />
  )
}

/**
 * « The session of <account> ended » with « Add it again », once the server
 * signed out an account while others stay (D373). The session machine holds
 * the account that ended; this hands it to the toast queue once, then clears
 * it there. A ref keeps the double run of StrictMode from showing it twice.
 * Used by App.
 */
function useAccountEndedToast(
  endedUserId: string | null,
  dismissEnded: () => void,
  addAgain: (userId: string) => void
): void {
  const { t } = useI18n()
  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (endedUserId === shown.current) return
    shown.current = endedUserId
    if (endedUserId === null) return
    showToast({
      message: t('accounts.ended', { name: endedUserId }),
      testId: 'account-ended',
      action: close => (
        <Button
          color="inherit"
          size="small"
          onClick={() => {
            addAgain(endedUserId)
            close()
          }}
          data-testid="account-add-again"
        >
          {t('accounts.addAgain')}
        </Button>
      )
    })
    dismissEnded()
  }, [endedUserId, dismissEnded, addAgain, t])
}
