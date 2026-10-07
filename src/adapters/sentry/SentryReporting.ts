import {
  feedbackIntegration,
  getFeedback,
  init,
  reactErrorHandler
} from '@sentry/react'

import { createConsentFilter } from './consentFilter'

export interface SentryOptions {
  dsn: string
  environment: string
  release: string
  /** Adds the feedback integration, without its button. */
  isFeedbackEnabled: boolean
  /** Errors leave only when this says so; feedback always does. */
  isConsented: () => boolean
}

/** Every text of the feedback form, in the language of the user. */
export interface FeedbackLabels {
  triggerLabel: string
  triggerAriaLabel: string
  formTitle: string
  messageLabel: string
  messagePlaceholder: string
  emailLabel: string
  emailPlaceholder: string
  submitButtonLabel: string
  cancelButtonLabel: string
  confirmButtonLabel: string
  successMessageText: string
  isRequiredLabel: string
  addScreenshotButtonLabel: string
  removeScreenshotButtonLabel: string
  highlightToolText: string
  hideToolText: string
  removeHighlightText: string
  errorEmptyMessageText: string
  errorNoClientText: string
  errorTimeoutText: string
  errorForbiddenText: string
  errorGenericText: string
}

export interface ReactErrorHandlers {
  onUncaughtError: (error: unknown, info: object) => void
  onCaughtError: (error: unknown, info: object) => void
  onRecoverableError: (error: unknown, info: object) => void
}

/**
 * The button floats at the bottom right (ADR 011); lifted above the composer,
 * whose send button sits there.
 */
const WIDGET_INSET = 'auto 16px 96px auto'
const WIDGET_HOST_ID = 'sentry-feedback'

/**
 * Starts Sentry: errors of the page, tagged with the app and its version, and
 * the user feedback form. No user is set: the Matrix id is personal (D40).
 */
export function startSentry(options: SentryOptions): ReactErrorHandlers {
  init({
    dsn: options.dsn,
    environment: options.environment,
    release: options.release,
    initialScope: { tags: { app: 'twake-chat' } },
    beforeSend: createConsentFilter(options.isConsented),
    integrations: options.isFeedbackEnabled
      ? [
          // Never the async variant: it loads its code from Sentry's CDN,
          // which `script-src 'self'` refuses
          feedbackIntegration({
            autoInject: false,
            enableScreenshot: true,
            showBranding: false,
            showName: false,
            showEmail: true,
            isEmailRequired: false
          })
        ]
      : []
  })
  return {
    onUncaughtError: reactErrorHandler(),
    onCaughtError: reactErrorHandler(),
    onRecoverableError: reactErrorHandler()
  }
}

/** Shows the floating feedback button; the result takes it away. Null: not enabled. */
export function mountFeedbackWidget(
  labels: FeedbackLabels
): (() => void) | null {
  const feedback = getFeedback()
  if (!feedback) return null
  const widget = feedback.createWidget(labels)
  document
    .getElementById(WIDGET_HOST_ID)
    ?.style.setProperty('--inset', WIDGET_INSET)
  return () => {
    widget.removeFromDom()
  }
}
