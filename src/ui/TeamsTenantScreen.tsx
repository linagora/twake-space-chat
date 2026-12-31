import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type AppConfig } from '@/app/config'
import { reloadPage } from '@/app/reloadPage'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { ContactLink } from './ContactLink'
import { useI18n } from './useI18n'

export function TeamsTenantScreen({
  config
}: {
  config: AppConfig
}): ReactElement {
  const { t } = useI18n()
  const reason = config.teamsTenant?.account ? 'notConnected' : 'notConfirmed'
  return (
    <CenteredState
      isPage
      title={t(`teamsTenant.${reason}`)}
      text={t(`teamsTenant.${reason}Text`)}
      data-testid="teams-tenant"
    >
      <Button
        variant="contained"
        onClick={reloadPage}
        data-testid="teams-tenant-check"
      >
        {t('teamsTenant.checkAgain')}
      </Button>
      {config.supportUrl ? <ContactLink url={config.supportUrl} /> : null}
    </CenteredState>
  )
}
