import {
  addBreadcrumb,
  captureException,
  flush,
  init,
  reactErrorHandler
} from '@sentry/react'

import {
  attachFeedback,
  makeFeedbackIntegration
} from '@linagora/twake-feedback/sentry'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

import { scrubBreadcrumb, scrubEvent } from './scrub'
import { makeShrinkingTransport } from './shrinkScreenshots'

interface SentryOptions {
  dsn: string
  environment: string
  /** A path of the own origin the envelopes go through, or null. */
  tunnel: string | null
  release: string
  /** Adds the feedback integration, without Sentry's own button. */
  isFeedbackEnabled: boolean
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
  /**
   * Sends what Sentry still holds, `timeoutMs` at most: false when it could
   * not send everything in time. Asked before the page reloads by itself.
   */
  flush: (timeoutMs: number) => Promise<boolean>
}

export interface ReactErrorHandlers {
  onUncaughtError: (error: unknown, info: object) => void
  onCaughtError: (error: unknown, info: object) => void
  onRecoverableError: (error: unknown, info: object) => void
}

function causeTags(
  errcode?: string,
  status?: string,
  errorClass?: string,
  eventType?: string
): Record<string, string> {
  return {
    ...(errcode && { errcode }),
    ...(status && { http_status: status }),
    ...(errorClass && { error_class: errorClass }),
    ...(eventType && { event_type: eventType })
  }
}

/** Sends an error met out of the page, tagged and fingerprinted by cause. */
function captureDiagnostic(
  error: Error,
  area: string,
  operation: string,
  cause?: DiagnosticCause
): void {
  // A warning of the SDK is the trail of a later error, not an issue
  if (operation === 'warn') {
    addBreadcrumb({ category: area, level: 'warning', message: error.message })
    return
  }
  const { errcode, httpStatus, errorClass, eventType, storageLeft } =
    cause ?? {}
  const status = httpStatus === undefined ? undefined : String(httpStatus)
  captureException(error, {
    tags: {
      area,
      operation,
      ...causeTags(errcode, status, errorClass, eventType),
      // A tag only, out of the fingerprint: one issue whatever was left
      ...(storageLeft && { storage_left: storageLeft })
    },
    // one issue per cause, as « Error sending event » hides it
    fingerprint: [
      area,
      operation,
      error.name,
      ...(cause ? [errcode ?? '', status ?? '', errorClass ?? ''] : []),
      // Added only when known: the other issues keep their fingerprint
      ...(eventType ? [eventType] : [])
    ]
  })
}

/**
 * Starts Sentry: errors of the page, tagged with the app and its version, and
 * the user feedback form. No user is set: the Matrix id is personal (D40).
 */
export function startSentry(options: SentryOptions): StartedSentry {
  const feedback = options.isFeedbackEnabled ? makeFeedbackIntegration() : null
  init({
    dsn: options.dsn,
    environment: options.environment,
    ...(options.tunnel && { tunnel: options.tunnel }),
    release: options.release,
    transport: makeShrinkingTransport,
    initialScope: { tags: { app: 'twake-chat' } },
    beforeSend: scrubEvent,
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
    report: captureDiagnostic,
    flush
  }
}
