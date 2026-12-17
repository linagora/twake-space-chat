import { type AnalyticsEvent } from '@/application/analytics/events'

export interface Analytics {
  track(event: AnalyticsEvent): void
  page(view: string): void
  setConsent(isGranted: boolean): void
  reset(): void
}
