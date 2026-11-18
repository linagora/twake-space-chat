import { captureException, init, reactErrorHandler } from '@sentry/react'

import {
  attachFeedback,
  makeFeedbackIntegration
} from '@linagora/twake-feedback/sentry'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

import { createConsentFilter } from './consentFilter'
import { scrubBreadcrumb, scrubEvent } from './scrub'
import { makeShrinkingTransport } from './shrinkScreenshots'

interface SentryOptions {
  dsn: string
  environment: string
  release: string
  /** Adds the feedback integration, without Sentry's own button. */
  isFeedbackEnabled: boolean
  /** Errors leave only when this says so; feedback always does. */
  isConsented: () => boolean
}

/** Texts of the feedback form, by the name of Sentry's label. */
export type FeedbackLabels = Readonly<Record<string, string>>

export interface StartedSentry {
  handlers: ReactErrorHandlers
  /** Opens the feedback form when `el` is clicked; the result detaches it. */
  attach: (el: HTMLElement, labels: FeedbackLabels) => () => void
  /** Follows the theme of the app in the feedback form. */
  setColorScheme: (scheme: 'light' | 'dark' | 'system') => void
  /** An error met out of the page (the shared worker), grouped by where. */
  report: (
    error: Error,
    area: string,
    operation: string,
    cause?: DiagnosticCause
  ) => void
}

export interface ReactErrorHandlers {
  onUncaughtError: (error: unknown, info: object) => void
  onCaughtError: (error: unknown, info: object) => void
  onRecoverableError: (error: unknown, info: object) => void
}

function causeTags(
  errcode?: string,
  status?: string,
  errorClass?: string
): Record<string, string> {
  return {
    ...(errcode && { errcode }),
    ...(status && { http_status: status }),
    ...(errorClass && { error_class: errorClass })
  }
}

/** Sends an error met out of the page, tagged and fingerprinted by cause. */
function captureDiagnostic(
  error: Error,
  area: string,
  operation: string,
  cause?: DiagnosticCause
): void {
  const { errcode, httpStatus, errorClass } = cause ?? {}
  const status = httpStatus === undefined ? undefined : String(httpStatus)
  captureException(error, {
    tags: { area, operation, ...causeTags(errcode, status, errorClass) },
    // one issue per cause, as « Error sending event » hides it
    fingerprint: [
      area,
      operation,
      error.name,
      ...(cause ? [errcode ?? '', status ?? '', errorClass ?? ''] : [])
    ]
  })
}

/**
 * Starts Sentry: errors of the page, tagged with the app and its version, and
 * the user feedback form. No user is set: the Matrix id is personal (D40).
 */
export function startSentry(options: SentryOptions): StartedSentry {
  const feedback = options.isFeedbackEnabled ? makeFeedbackIntegration() : null
  const consent = createConsentFilter(options.isConsented)
  init({
    dsn: options.dsn,
    environment: options.environment,
    release: options.release,
    transport: makeShrinkingTransport,
    initialScope: { tags: { app: 'twake-chat' } },
    beforeSend: event => {
      const kept = consent(event)
      return kept && scrubEvent(kept)
    },
    beforeBreadcrumb: scrubBreadcrumb,
    // The sync integration, bundled: the async one loads its code from
    // Sentry's CDN, which `script-src 'self'` refuses
    integrations: feedback ? [feedback] : []
  })
  return {
    handlers: {
      onUncaughtError: reactErrorHandler(),
      onCaughtError: reactErrorHandler(),
      onRecoverableError: reactErrorHandler()
    },
    attach: (el, labels) =>
      feedback ? attachFeedback(feedback, el, labels) : () => undefined,
    setColorScheme: scheme => {
      feedback?.setTheme(scheme)
    },
    report: captureDiagnostic
  }
}
