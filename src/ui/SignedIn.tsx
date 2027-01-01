import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { INTENTS_PATH } from '@/app/embedSignIn'
import { useSession, type SessionApi } from '@/app/session'

import { BackgroundAccount } from './BackgroundAccount'
import { LiveUpdates } from './LiveUpdates'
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

export function SignedIn({
  config,
  ready
}: {
  config: AppConfig
  ready: Extract<SessionApi['state'], { status: 'ready' }>
}): ReactElement | null {
  const { dismissEnded } = useSession()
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
      ready.accounts.map(account => ({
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
  const value = values.find(each => each.userId === ready.activeUserId)
  useAccountEndedToast(ready.endedUserId, dismissEnded, setAddAgain)
  if (value) setDraftAccount(value.userId)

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
