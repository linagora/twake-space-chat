import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { useSession } from '@/app/session'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { LoginScreen } from './LoginScreen'
import { StartingScreen } from './StartingScreen'
import { SignedIn } from './signedInPanel'
import { useI18n } from './useI18n'

export function App({ config }: { config: AppConfig }): ReactElement {
  const { state, takeOver } = useSession()
  const { t } = useI18n()

  if (state.status === 'loading') {
    return (
      <StartingScreen
        homeserverUrl={state.homeserverUrl}
        lastRoomsOf={state.lastRoomsOf}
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
  return <SignedIn config={config} ready={state} />
}
