import { useEffect } from 'react'

import { setErrorReportingConsent } from '@/app/errorReporting'

import { useAnalyticsConsent } from './AnalyticsConsentBar'

/**
 * Tells error reporting what the user chose for analytics (D40): the errors
 * of the page leave only after a yes, and stop with a no or a sign-out.
 */
export function ErrorReportingConsent(): null {
  const isGranted = useAnalyticsConsent()?.choice === true
  useEffect(() => {
    setErrorReportingConsent(isGranted)
    return () => {
      setErrorReportingConsent(false)
    }
  }, [isGranted])
  return null
}
