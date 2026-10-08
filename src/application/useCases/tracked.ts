import { type AnalyticsEvent } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'

/**
 * Tracks the action, runs it, tracks its failure (and its success when
 * `success` is given): the outcome is returned.
 */
export async function tracked<R extends { ok: boolean }>(
  analytics: Analytics,
  action: AnalyticsEvent,
  run: () => Promise<R>,
  failure: (errorCode: string) => AnalyticsEvent,
  success?: (result: R) => AnalyticsEvent
): Promise<R> {
  analytics.track(action)
  const result = await run()
  if (!result.ok) {
    analytics.track(
      failure('error' in result ? String(result.error) : 'unknown')
    )
  } else if (success) {
    analytics.track(success(result))
  }
  return result
}
