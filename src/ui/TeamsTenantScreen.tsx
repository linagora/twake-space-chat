import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { reloadPage } from '@/app/reloadPage'
import { isTeamsTab } from '@/app/teamsTab'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { ContactLink } from './ContactLink'
import { useI18n } from './useI18n'

function findReason({
  teamsTenant
}: AppConfig): 'outsideTeams' | 'notConnected' | 'notConfirmed' {
  if (!isTeamsTab()) return 'outsideTeams'
  return teamsTenant?.account ? 'notConnected' : 'notConfirmed'
}

export function TeamsTenantScreen({
  config
}: {
  config: AppConfig
}): ReactElement {
  const { t } = useI18n()
  const reason = findReason(config)
  return (
    <CenteredState
      isPage
      title={t(`teamsTenant.${reason}`)}
      text={t(`teamsTenant.${reason}Text`)}
      data-testid="teams-tenant"
    >
      {reason === 'outsideTeams' ? null : (
        <Button
          variant="contained"
          onClick={reloadPage}
          data-testid="teams-tenant-check"
        >
          {t('teamsTenant.checkAgain')}
        </Button>
      )}
      {config.supportUrl ? <ContactLink url={config.supportUrl} /> : null}
    </CenteredState>
  )
}
