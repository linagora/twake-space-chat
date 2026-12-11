import type * as SentryReporting from '@/adapters/sentry/SentryReporting'
import type {
  FeedbackLabels,
  ReactErrorHandlers,
  StartedSentry
} from '@/adapters/sentry/SentryReporting'
import { scrubUrl } from '@/adapters/sentry/scrub'
import type { DiagnosticContext } from '@/application/ports/Diagnostics'

import { APP_VERSION, BUILD_ID, type SentryConfig } from './config'

export type { FeedbackLabels }

/** What the UI needs of the feedback form: the button plugs it, the theme styles it. */
export type FeedbackService = Pick<StartedSentry, 'attach' | 'setColorScheme'>

type SentryModule = typeof SentryReporting

// Loaded after the configuration, and only with a DSN: the Sentry SDK stays
// out of the initial JavaScript of the app (npm run budget)
let feedback: FeedbackService | null = null
let started: StartedSentry | null = null

/**
 * Starts Sentry when there is a DSN. The handlers go to `createRoot`; null
 * without Sentry. A SDK that cannot load must not stop the app.
 */
export async function startErrorReporting(
  config: SentryConfig | null,
  load: () => Promise<SentryModule> = () =>
    import('@/adapters/sentry/SentryReporting')
): Promise<ReactErrorHandlers | null> {
  if (!config) return null
  try {
    const sentry = (await load()).startSentry({
      dsn: config.dsn,
      environment: config.environment,
      tunnel: config.tunnel,
      // The version alone names every build of main alike: the build tells
      // whether a tab ran an older one (D594)
      release: `${APP_VERSION}+${BUILD_ID}`,
      isFeedbackEnabled: config.isFeedbackEnabled
    })
    feedback = config.isFeedbackEnabled ? sentry : null
    started = sentry
    return sentry.handlers
  } catch (error) {
    console.warn(
      'error reporting did not start',
      error instanceof Error ? error.name : 'unknown'
    )
    return null
  }
}

/**
 * The feedback form, for the shell of the standalone app only: null when the
 * feedback is not enabled (or Sentry did not start), so no button is shown.
 * Known before the first render: the app starts Sentry first.
 */
export function getFeedbackService(): FeedbackService | null {
  return feedback
}

/**
 * An error the shared worker met, or one a screen caught and names (the
 * stage of a failed Drive picker, #1257): Sentry scrubs it (D40). The message
 * is scrubbed of ids and cut; nothing else of the error leaves.
 */
export function reportDiagnostic(
  error: unknown,
  context: DiagnosticContext
): void {
  if (!started || !(error instanceof Error)) return
  const plain = new Error(scrubUrl(error.message).slice(0, 200))
  plain.name = error.name
  started.report(plain, context.area, context.operation, context.cause)
}

/**
 * Sends what the error reporting still holds, before the page goes (the
 * reload for a closed keys store, D781): Sentry sends on its own time, and a
 * reload would cut a report made just before.
 *
 * How: asks the started Sentry to flush and waits for its answer. Done at
 * once when Sentry is not started; never rejects, whatever Sentry does: the
 * page must reload all the same.
 *
 * Used by: storeClosedReload.ts.
 *
 * @param timeoutMs how long Sentry may take to send
 */
export async function flushErrorReporting(timeoutMs: number): Promise<void> {
  try {
    await started?.flush(timeoutMs)
  } catch (error) {
    console.warn(
      'error reporting did not flush',
      error instanceof Error ? error.name : 'unknown'
    )
  }
}

/** For tests: the state of a run of the app. */
export function resetErrorReporting(): void {
  feedback = null
  started = null
}
