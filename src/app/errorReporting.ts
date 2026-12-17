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

export type FeedbackService = Pick<StartedSentry, 'attach' | 'setColorScheme'>

type SentryModule = typeof SentryReporting

let feedback: FeedbackService | null = null
let started: StartedSentry | null = null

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

export function getFeedbackService(): FeedbackService | null {
  return feedback
}

export function reportDiagnostic(
  error: unknown,
  context: DiagnosticContext
): void {
  if (!started || !(error instanceof Error)) return
  const plain = new Error(scrubUrl(error.message).slice(0, 200))
  plain.name = error.name
  started.report(plain, context.area, context.operation, context.cause)
}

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

export function resetErrorReporting(): void {
  feedback = null
  started = null
}
