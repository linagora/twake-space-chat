import { useCallback, useEffect, type ReactElement } from 'react'

import {
  FeedbackButton as SharedFeedbackButton,
  getFeedbackLabels
} from '@linagora/twake-feedback'
import { useColorScheme } from '@linagora/twake-mui'

import { type FeedbackService, getFeedbackService } from '@/app/errorReporting'
import { FLOATING_BUTTONS_HEIGHT } from '@/ds/Timeline/FloatingButtons'

import { useI18n } from './useI18n'

/**
 * Px kept free at the bottom: the composer, whose send button sat under the
 * old button, then the « @ » and « ↓ » buttons of the timeline, which sit on
 * it (#1387). The button starts above both and cannot be dragged into them.
 */
const COMPOSER_CLEARANCE = 80
const BOTTOM_OFFSET = COMPOSER_CLEARANCE + FLOATING_BUTTONS_HEIGHT

/**
 * The draggable feedback button of `@linagora/twake-feedback` (D40), for the
 * standalone shell only: the shell of an embed route never mounts it. Nothing
 * when the feedback is not enabled.
 */
export function FeedbackButton(): ReactElement | null {
  const feedback = getFeedbackService()
  return feedback ? <EnabledFeedbackButton feedback={feedback} /> : null
}

function EnabledFeedbackButton({
  feedback
}: {
  feedback: FeedbackService
}): ReactElement {
  const { lang } = useI18n()
  const { colorScheme = 'system' } = useColorScheme()
  useEffect(() => {
    feedback.setColorScheme(colorScheme)
  }, [feedback, colorScheme])
  // Memoized: a new function detaches the form, and closes it if it is open
  const attach = useCallback(
    (el: HTMLElement) => feedback.attach(el, getFeedbackLabels(lang)),
    [feedback, lang]
  )
  return (
    <SharedFeedbackButton
      attach={attach}
      storageKey="twake-chat"
      bottomOffset={BOTTOM_OFFSET}
    />
  )
}
