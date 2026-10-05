import { useEffect, useState, type ReactElement } from 'react'
import { matchPath, useLocation } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { ConsentBar } from '@/ds/ConsentBar/ConsentBar'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** Asks once whether usage may be measured; nothing when PostHog is off. */
export function AnalyticsConsentBar(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const consent = app.analyticsConsent
  const [isAsked, setIsAsked] = useState(() => consent?.read() !== null)

  if (!consent || isAsked) return null
  const answer = (isGranted: boolean): void => {
    consent.choose(isGranted, 'pointer')
    setIsAsked(true)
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
    app.trackPage(view)
  }, [app, view, pathname])
  return null
}
