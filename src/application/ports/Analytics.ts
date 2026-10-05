import { type AnalyticsEvent } from '@/application/analytics/events'

/**
 * Product analytics. Every method is fire and forget: it returns nothing and
 * never throws, so that tracking cannot block, delay or break an action.
 */
export interface Analytics {
  track(event: AnalyticsEvent): void
  /** `view` is a route pattern, never a resolved URL. */
  page(view: string): void
  identify(userId: string): void
  reset(): void
}
