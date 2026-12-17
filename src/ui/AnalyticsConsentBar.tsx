import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { ConsentBar } from '@/ds/ConsentBar/ConsentBar'

import { createVisibleClock, viewOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { usePerformanceReport } from './performanceReport'
import { chatKeys, syncStateQuery } from './queries'
import { useI18n } from './useI18n'
import { usePageCapture } from './usePageCapture'
import { useSettingsSnapshot } from './useSettingsSnapshot'

export function useAnalyticsConsent(): {
  choice: boolean | null | undefined
  choose: (isGranted: boolean) => void
} | null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const consent = app.settings.analyticsConsent
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))
  const key = chatKeys.analyticsConsent(accountKey, syncState)
  const { data: choice } = useQuery({
    queryKey: key,
    enabled: consent !== null,
    queryFn: () => consent?.read() ?? null
  })
  if (!consent) return null
  return {
    choice,
    choose: isGranted => {
      queryClient.setQueryData(key, isGranted)
      void consent.choose(isGranted, 'pointer')
    }
  }
}

export function AnalyticsConsentBar(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const consent = useAnalyticsConsent()
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))

  if (!consent || syncState !== 'ready' || consent.choice !== null) return null
  const answer = (isGranted: boolean): void => {
    consent.choose(isGranted)
  }
  return (
    <ConsentBar
      title={t('analytics.title')}
      text={t('analytics.text')}
      actions={
        <>
          <Button
            data-testid="analytics-refuse"
            onClick={() => {
              answer(false)
            }}
          >
            {t('analytics.refuse')}
          </Button>
          <Button
            variant="contained"
            data-testid="analytics-accept"
            onClick={() => {
              answer(true)
            }}
          >
            {t('analytics.accept')}
          </Button>
        </>
      }
    />
  )
}

export function PageViews(): null {
  const { app } = useChatApp()
  const { pathname } = useLocation()
  const consent = useAnalyticsConsent()
  const isGranted = consent?.choice === true
  const view = viewOf(pathname)
  const current = useRef(view)
  const isVisible = document.visibilityState !== 'hidden'
  const viewClock = useRef(
    createVisibleClock(() => performance.now(), isVisible)
  )
  const sessionClock = useRef(
    createVisibleClock(() => performance.now(), isVisible)
  )
  const isStarted = useRef(false)
  usePerformanceReport(app, isGranted)
  usePageCapture(current)
  useSettingsSnapshot(isGranted)
  useEffect(() => {
    app.tracking.trackPage(view)
    const durationMs = viewClock.current.take()
    if (durationMs > 0) {
      app.tracking.trackUiAction({
        name: 'page_left',
        view: current.current,
        durationMs
      })
    }
    current.current = view
  }, [app, view, pathname])
  useEffect(() => {
    if (!isGranted || isStarted.current) return
    isStarted.current = true
    app.tracking.trackUiAction({ name: 'session_started' })
  }, [app, isGranted])
  useEffect(() => {
    const onVisibility = (): void => {
      const visible = document.visibilityState !== 'hidden'
      viewClock.current.setVisible(visible)
      sessionClock.current.setVisible(visible)
      if (visible) return
      const durationMs = viewClock.current.take()
      if (durationMs > 0) {
        app.tracking.trackUiAction({
          name: 'page_left',
          view: current.current,
          durationMs
        })
      }
      app.tracking.trackUiAction({
        name: 'session_ended',
        activeMs: sessionClock.current.take()
      })
    }
    document.addEventListener('visibilitychange', onVisibility, true)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility, true)
    }
  }, [app])
  return null
}
