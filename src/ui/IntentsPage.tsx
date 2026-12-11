import { useQuery } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { MailShareScreen } from './MailShareScreen'
import { useChatApp } from './chatAppContext'
import { intentServiceQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The page `/intents` of the intents Twake Mail starts in a frame of its own
 * (cozy-interapp, `createService`): today the intent SHARE on `io.cozy.mails`
 * (« Discuss in Chat »), the one the manifest declares.
 *
 * How it works: one TanStack Query makes the service of the intent and reads
 * the e-mail it carries (the stack of the workplace gives the token to read
 * the intent). An e-mail of the contract shows the screen; its « Send » ends the
 * intent with `terminate(room, event, link)`, « Cancel » with `cancel()`.
 * Anything else, or no service, is said, and « Close » cancels when there is a
 * service to cancel.
 *
 * Used by: App, on the path `/intents`.
 */
export function IntentsPage(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data, isError } = useQuery(intentServiceQuery(app, accountKey))
  const service = data?.service
  // Twake Mail may show the frame once there is something in it to show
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
