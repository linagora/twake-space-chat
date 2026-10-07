import type * as SentryReporting from '@/adapters/sentry/SentryReporting'
import type {
  FeedbackLabels,
  ReactErrorHandlers
} from '@/adapters/sentry/SentryReporting'

import { APP_VERSION, type SentryConfig } from './config'

export type { FeedbackLabels }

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
let loaded: Promise<SentryModule> | null = null
let isFeedbackEnabled = false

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
    loaded = load()
    const sentry = await loaded
    isFeedbackEnabled = config.isFeedbackEnabled
    return sentry.startSentry({
      dsn: config.dsn,
      environment: config.environment,
      release: APP_VERSION,
      isFeedbackEnabled: config.isFeedbackEnabled,
      isConsented: () => isConsented
    })
  } catch {
    loaded = null
    return null
  }
}

/**
 * The feedback button, for the shell of the standalone app only. The result
 * takes it away; a no-op when the feedback is off.
 */
export async function showFeedbackButton(
  labels: FeedbackLabels
): Promise<() => void> {
  if (!isFeedbackEnabled || !loaded) return () => undefined
  const sentry = await loaded
  return sentry.mountFeedbackWidget(labels) ?? (() => undefined)
}

/** For tests: the state of a run of the app. */
export function resetErrorReporting(): void {
  isConsented = false
  isFeedbackEnabled = false
  loaded = null
}
