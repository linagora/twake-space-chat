import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { INTENTS_PATH } from '@/app/embedSignIn'
import { useSession } from '@/app/session'
import { isTeamsTab } from '@/app/teamsTab'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { BackgroundAccount } from './BackgroundAccount'
import { LiveUpdates } from './LiveUpdates'
import { LoginScreen } from './LoginScreen'
import { RoomsScreen } from './RoomsScreen'
import { ChatAppProvider } from './chatAppContext'
import { setDraftAccount } from './drafts'
import { AddAccountDialog, IntentsPage, preloadIntentsPage } from './lazyPanels'
import { SharedLanguage } from './sharedLanguage'
import { ToastHost, showToast } from './toasts'
import { useI18n } from './useI18n'
import { SharedTheme } from './useThemeMode'

// After the load event: started earlier, the two chunks would hold it back.
function preloadIntentChunks(): void {
  preloadIntentsPage()
  void import('@/app/startIntentService').catch(() => null)
}
if (window.location.pathname === INTENTS_PATH) {
  if (document.readyState === 'complete') preloadIntentChunks()
  else window.addEventListener('load', preloadIntentChunks, { once: true })
}

export function App({ config }: { config: AppConfig }): ReactElement | null {
  const { state, takeOver, dismissEnded } = useSession()
  const { t } = useI18n()
  const ready = state.status === 'ready' ? state : null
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
  if (value) setDraftAccount(value.userId)

  if (state.status === 'loading') {
    return (
      <SplashLoader
        label={t('login.starting', { url: state.homeserverUrl })}
        isLabelShown={isTeamsTab()}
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
      {values
        .filter(each => each !== value)
        .map(each => (
          <ChatAppProvider key={each.userId} value={each}>
            <BackgroundAccount />
          </ChatAppProvider>
        ))}
      <ToastHost />
      <ChatAppProvider key={value.userId} value={value}>
        <LiveUpdates />
        <SharedTheme />
        <SharedLanguage />
        <Screen />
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

function Screen(): ReactElement {
  if (window.location.pathname === INTENTS_PATH) return <IntentsPage />
  return (
    <BrowserRouter>
      <RoomsScreen />
    </BrowserRouter>
  )
}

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
