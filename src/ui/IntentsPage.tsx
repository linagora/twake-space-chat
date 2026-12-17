import { useQuery } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { MailShareScreen } from './MailShareScreen'
import { useChatApp } from './chatAppContext'
import { intentServiceQuery } from './queries'
import { useI18n } from './useI18n'

export function IntentsPage(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data, isError } = useQuery(intentServiceQuery(app, accountKey))
  const service = data?.service
  useEffect(() => {
    service?.notifyReadyToUse()
  }, [service])

  if (data?.share) {
    return (
      <MailShareScreen
        share={data.share}
        onDone={done => {
          data.service.terminate(done)
        }}
        onCancel={() => {
          data.service.cancel()
        }}
      />
    )
  }
  if (!data && !isError) return <></>
  return (
    <Stack padding={2} gap={2} align="start">
      <Alert severity="error" role="alert">
        {t('mailShare.unavailable')}
      </Alert>
      {service ? (
        <Button
          data-testid="intents-close"
          onClick={() => {
            service.cancel()
          }}
        >
          {t('common.close')}
        </Button>
      ) : null}
    </Stack>
  )
}
