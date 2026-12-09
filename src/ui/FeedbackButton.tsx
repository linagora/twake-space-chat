import { useCallback, useEffect, type ReactElement } from 'react'

import { FeedbackBarButton, getFeedbackLabels } from '@linagora/twake-feedback'
import { useColorScheme } from '@linagora/twake-mui'

import { type FeedbackService, getFeedbackService } from '@/app/errorReporting'

import { useI18n } from './useI18n'

/**
 * The feedback icon button of `@linagora/twake-feedback` (D40), made for a slot
 * of a top bar (Dxxx): `slots.right` of TwakeBar, `feedback` of the local
 * AppBar. Used by: AppFrame (standalone frame only, never an embed route).
 * Nothing when the feedback is not enabled.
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
  return <FeedbackBarButton attach={attach} />
}
