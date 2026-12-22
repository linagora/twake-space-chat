import { useQuery } from '@tanstack/react-query'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import {
  connectSpaceOverlay,
  overlayRegionMessage,
  useMediaQuery,
  useTheme,
  type SpaceOverlay
} from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { INTENTS_PATH } from '@/app/embedSignIn'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { DirectChatIntent } from './DirectChatIntent'
import { IntentUnavailable } from './IntentUnavailable'
import { MailShareScreen } from './MailShareScreen'
import { useChatApp } from './chatAppContext'
import {
  IntentCallOverlay,
  type IntentCallOverlayTarget
} from './intentCallOverlay'
import { intentServiceQuery } from './queries'
import { useI18n } from './useI18n'

const noBody = (): null => null
const noSubscription = (): (() => void) => () => undefined

function connectIntentCallOverlay(): SpaceOverlay | null {
  if (
    window.location.pathname !== INTENTS_PATH ||
    !window.name.startsWith('twake-calendar-chat-') ||
    !document.referrer
  ) {
    return null
  }
  const parentOrigin = new URL(document.referrer).origin
  return connectSpaceOverlay(region => {
    window.parent.postMessage(overlayRegionMessage(region), parentOrigin)
  })
}

function useCalendarCallOverlay(): IntentCallOverlayTarget | undefined {
  const [overlay] = useState(connectIntentCallOverlay)
  const body = useSyncExternalStore(
    overlay?.subscribe ?? noSubscription,
    overlay?.getBody ?? noBody
  )
  const viewport = body?.ownerDocument.defaultView
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'), {
    matchMedia: viewport?.matchMedia.bind(viewport)
  })
  return useMemo(
    () => (body ? { container: body, fullScreen } : undefined),
    [body, fullScreen]
  )
}
export function IntentsPage(): ReactElement {
  const callOverlay = useCalendarCallOverlay()
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data, isError } = useQuery(intentServiceQuery(app, accountKey))
  if (data?.kind === 'directChat') {
    return (
      <IntentCallOverlay.Provider value={callOverlay}>
        <DirectChatIntent
          userId={data.userId}
          service={data.service}
          hasDock={data.hasDock}
        />
      </IntentCallOverlay.Provider>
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
