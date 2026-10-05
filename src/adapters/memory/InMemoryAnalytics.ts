import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

/** Keeps the events in memory: for tests, and when analytics is off. */
export class InMemoryAnalytics implements Analytics {
  readonly events: AnalyticsEvent[] = []
  readonly views: string[] = []
  consent: boolean | null = null

  setConsent(isGranted: boolean): void {
    this.consent = isGranted
  }

  track(event: AnalyticsEvent): void {
    this.events.push(event)
  }

  page(view: string): void {
    this.views.push(view)
  }

  resets = 0

  reset(): void {
    this.resets += 1
  }
}
