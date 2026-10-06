import { useEffect } from 'react'

import { type FeedbackLabels, showFeedbackButton } from '@/app/errorReporting'

import { useI18n } from './useI18n'

/**
 * The floating « Feedback » button of Sentry (D40), for the standalone shell
 * only: the shell of an embed route never mounts it. Nothing when the
 * feedback is not enabled. The labels come from the translations of the app.
 */
export function FeedbackButton(): null {
  const { t, lang } = useI18n()
  useEffect(() => {
    const labels: FeedbackLabels = {
      triggerLabel: t('feedback.trigger'),
      triggerAriaLabel: t('feedback.triggerAria'),
      formTitle: t('feedback.formTitle'),
      messageLabel: t('feedback.messageLabel'),
      messagePlaceholder: t('feedback.messagePlaceholder'),
      emailLabel: t('feedback.emailLabel'),
      emailPlaceholder: t('feedback.emailPlaceholder'),
      submitButtonLabel: t('feedback.submit'),
      cancelButtonLabel: t('feedback.cancel'),
      confirmButtonLabel: t('feedback.confirm'),
      successMessageText: t('feedback.success'),
      isRequiredLabel: t('feedback.required'),
      addScreenshotButtonLabel: t('feedback.addScreenshot'),
      removeScreenshotButtonLabel: t('feedback.removeScreenshot'),
      highlightToolText: t('feedback.highlight'),
      hideToolText: t('feedback.hide'),
      removeHighlightText: t('feedback.removeHighlight'),
      errorEmptyMessageText: t('feedback.errorEmptyMessage'),
      errorNoClientText: t('feedback.errorNoClient'),
      errorTimeoutText: t('feedback.errorTimeout'),
      errorForbiddenText: t('feedback.errorForbidden'),
      errorGenericText: t('feedback.errorGeneric')
    }
    let isCancelled = false
    let remove: (() => void) | null = null
    void showFeedbackButton(labels).then(removeButton => {
      if (isCancelled) removeButton()
      else remove = removeButton
      return null
    })
    return () => {
      isCancelled = true
      remove?.()
    }
  }, [t, lang])
  return null
}
