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

/**
 * Passive error reporting follows the analytics consent (D40): the ui says
 * what the user chose once the account settings are known, the events wait.
 */
let isConsented = false

export function setErrorReportingConsent(isGranted: boolean): void {
  isConsented = isGranted
}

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
      // The version alone names every build of main alike: the build tells
      // whether a tab ran an older one (D594)
      release: `${APP_VERSION}+${BUILD_ID}`,
      isFeedbackEnabled: config.isFeedbackEnabled,
      isConsented: () => isConsented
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
 * An error the shared worker met: Sentry applies the consent. The message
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

/** For tests: the state of a run of the app. */
export function resetErrorReporting(): void {
  isConsented = false
  feedback = null
  started = null
}
