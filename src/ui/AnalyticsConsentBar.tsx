import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'
import { matchPath, useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { type ConsentScope } from '@/application/useCases/analyticsConsent'
import { ConsentBar } from '@/ds/ConsentBar/ConsentBar'

import { useChatApp } from './chatAppContext'
import { syncStateQuery } from './queries'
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
  const key = ['analytics-consent', accountKey, syncState]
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

/** The screens, as route patterns: an id never leaves the browser. */
const VIEWS = ['/rooms/:roomId', '/activity', '/']

/** Reports each screen shown (`$pageview`), once consent is given. */
export function PageViews(): null {
  const { app } = useChatApp()
  const { pathname } = useLocation()
  const view =
    VIEWS.find(pattern => matchPath(pattern, pathname) !== null) ?? '*'
  // Another room is another view shown, under the same pattern
  useEffect(() => {
    app.tracking.trackPage(view)
  }, [app, view, pathname])
  return null
}
