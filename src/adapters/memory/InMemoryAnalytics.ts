import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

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
