import { type AnalyticsEvent } from '@/application/analytics/events'

/**
 * Product analytics, sent to the server, which publishes them (twake-react-
 * app §12): the app never knows PostHog, and the server derives who the user
 * is from the session. Every method is fire and forget: it returns nothing
 * and never throws, so that tracking cannot block, delay or break an action.
 */
export interface Analytics {
  track(event: AnalyticsEvent): void
  /** `view` is a route pattern, never a resolved URL. */
  page(view: string): void
  /** Nothing is sent before `setConsent(true)`; false drops what waits. */
  setConsent(isGranted: boolean): void
  /** At sign-out: drops what waits to be sent. */
  reset(): void
}
