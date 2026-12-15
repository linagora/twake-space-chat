import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type ReactElement } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { DirectChatIntent } from './DirectChatIntent'
import { IntentUnavailable } from './IntentUnavailable'
import { MailShareScreen } from './MailShareScreen'
import { useChatApp } from './chatAppContext'
import { intentServiceQuery } from './queries'
import { useI18n } from './useI18n'

export function IntentsPage(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data, isError } = useQuery(intentServiceQuery(app, accountKey))
  if (data?.kind === 'directChat') {
    return (
      <DirectChatIntent
        userId={data.userId}
        service={data.service}
        hasDock={data.hasDock}
      />
    )
  }
  if (data) return <MailShareIntent data={data} />
  if (!isError) return <SplashLoader label={t('common.loading')} />
  return <IntentUnavailable message={t('intent.unavailable')} />
}

function MailShareIntent({
  data
}: {
  data: Extract<
    Awaited<ReturnType<ChatApp['startIntentService']>>,
    { kind: 'mailShare' }
  >
}): ReactElement {
  const { t } = useI18n()
  const { service, share } = data
  const notified = useRef<typeof service | null>(null)
  useEffect(() => {
    if (notified.current === service) return
    notified.current = service
    service.notifyReadyToUse()
  }, [service])

  if (share) {
    return (
      <MailShareScreen
        share={share}
        onDone={done => {
          service.terminate(done)
        }}
        onCancel={() => {
          service.cancel()
        }}
      />
    )
  }
  return (
    <IntentUnavailable
      message={t('mailShare.unavailable')}
      onClose={() => {
        service.cancel()
      }}
    />
  )
}
