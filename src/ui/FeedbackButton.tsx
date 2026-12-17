import { useCallback, useEffect, type ReactElement } from 'react'

import { FeedbackBarButton, getFeedbackLabels } from '@linagora/twake-feedback'
import { useColorScheme } from '@linagora/twake-mui'

import { type FeedbackService, getFeedbackService } from '@/app/errorReporting'

import { useI18n } from './useI18n'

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
  const attach = useCallback(
    (el: HTMLElement) => feedback.attach(el, getFeedbackLabels(lang)),
    [feedback, lang]
  )
  return <FeedbackBarButton attach={attach} />
}
