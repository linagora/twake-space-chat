import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, type ReactElement } from 'react'
import { useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type ConsentScope } from '@/application/useCases/analyticsConsent'
import { ConsentBar } from '@/ds/ConsentBar/ConsentBar'

import {
  createVisibleClock,
  inputOf,
  viewOf,
  resolveClickTarget
} from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { usePerformanceReport } from './performanceReport'
import { chatKeys, syncStateQuery } from './queries'
import { useI18n } from './useI18n'

/** The texts of the choice, for what is configured (D40). */
export function consentTexts(scope: ConsentScope): {
  text: 'analytics.text' | 'analytics.textErrors' | 'analytics.textBoth'
  setting:
    'analytics.setting' | 'analytics.settingErrors' | 'analytics.settingBoth'
} {
  if (scope === 'errors') {
    return { text: 'analytics.textErrors', setting: 'analytics.settingErrors' }
  }
  return scope === 'both'
    ? { text: 'analytics.textBoth', setting: 'analytics.settingBoth' }
    : { text: 'analytics.text', setting: 'analytics.setting' }
}

/**
 * The analytics choice, read from the account settings as the sync brings
 * them; `choose` keeps it there. Null without an analytics endpoint nor Sentry.
 */
export function useAnalyticsConsent(): {
  choice: boolean | null | undefined
  scope: ConsentScope
  choose: (isGranted: boolean) => void
} | null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const consent = app.settings.analyticsConsent
  // The settings come with the first sync: read again once it answered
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
    scope: consent.scope,
    choose: isGranted => {
      queryClient.setQueryData(key, isGranted)
      void consent.choose(isGranted, 'pointer')
    }
  }
}

/** Asks once what may be measured or reported; nothing without a target. */
export function AnalyticsConsentBar(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const consent = useAnalyticsConsent()
  // Asked only once the settings are known (they come with the first sync)
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))

  if (!consent || syncState !== 'ready' || consent.choice !== null) return null
  const answer = (isGranted: boolean): void => {
    consent.choose(isGranted)
  }
  return (
    <ConsentBar
      title={t('analytics.title')}
      text={t(consentTexts(consent.scope).text)}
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

/**
 * Reports each screen shown (`$pageview`) and left (`page_left`, with its
 * visible time), every click on a control (`ui_clicked`, its static test id
 * only, D404) and the session, once consent is given.
 */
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
  // Another room is another view shown, under the same pattern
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
    const onClick = (event: MouseEvent): void => {
      const hit = resolveClickTarget(event.target)
      if (!hit) return
      app.tracking.trackUiAction({
        name: 'ui_clicked',
        ...hit,
        view: current.current,
        input: inputOf(event)
      })
    }
    // Capture phase, so that it runs before the flush of HttpAnalytics made on
    // the same event: what is reported on hide leaves with it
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
    document.addEventListener('click', onClick, true)
    document.addEventListener('visibilitychange', onVisibility, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('visibilitychange', onVisibility, true)
    }
  }, [app])
  return null
}
