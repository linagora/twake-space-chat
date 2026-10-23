import { useSyncExternalStore, type ReactElement } from 'react'

import { Alert } from '@linagora/twake-mui'

import { Arriving } from '@/ds/Arriving/Arriving'

import { useI18n } from './useI18n'

function subscribe(listener: () => void): () => void {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

/** Shown while the browser says it has no network; gone when it is back. */
export function OfflineBanner(): ReactElement | null {
  const { t } = useI18n()
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  )
  if (isOnline) return null
  return (
    // Rare and worrying: it slides in rather than jolts the frame (D34)
    <Arriving from="translateY(-8px)" ms={200}>
      <Alert severity="warning" role="status" data-testid="offline-banner">
        {t('frame.offline')}
      </Alert>
    </Arriving>
  )
}
