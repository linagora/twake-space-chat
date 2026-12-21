import {
  addBreadcrumb,
  captureException,
  flush,
  init,
  reactErrorHandler,
  type ErrorEvent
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
  tunnel: string | null
  release: string
  isFeedbackEnabled: boolean
}

export type FeedbackLabels = Readonly<Record<string, string>>

export interface StartedSentry {
  handlers: ReactErrorHandlers
  attach: (el: HTMLElement, labels: FeedbackLabels) => () => void
  setColorScheme: (scheme: 'light' | 'dark' | 'system') => void
  report: (
    error: Error,
    area: string,
    operation: string,
    cause?: DiagnosticCause
  ) => void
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

function captureDiagnostic(
  error: Error,
  area: string,
  operation: string,
  cause?: DiagnosticCause
): void {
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
      ...(storageLeft && { storage_left: storageLeft })
    },
    fingerprint: [
      area,
      operation,
      error.name,
      ...(cause ? [errcode ?? '', status ?? '', errorClass ?? ''] : []),
      ...(eventType ? [eventType] : [])
    ]
  })
}

// The worker leaves a breadcrumb, and the page is on its way to a reload
const isAccountNotRunning = (event: ErrorEvent): boolean =>
  event.exception?.values?.length === 1 &&
  event.exception.values[0]?.value === 'account_not_running'

export function startSentry(options: SentryOptions): StartedSentry {
  const feedback = options.isFeedbackEnabled ? makeFeedbackIntegration() : null
  init({
    dsn: options.dsn,
    environment: options.environment,
    ...(options.tunnel && { tunnel: options.tunnel }),
    release: options.release,
    transport: makeShrinkingTransport,
    initialScope: { tags: { app: 'twake-chat' } },
    beforeSend: event =>
      isAccountNotRunning(event) ? null : scrubEvent(event),
    beforeBreadcrumb: scrubBreadcrumb,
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
