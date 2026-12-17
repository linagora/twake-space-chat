import { useEffect } from 'react'

import { useChatApp } from '../chatAppContext'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { describeCallError } from './useCall'

export function CallFailedNotice(): null {
  const { t } = useI18n()
  const controls = useChatApp().app.calls.callControls
  useEffect(
    () =>
      controls?.subscribeFrameFailures(error => {
        showToast({
          message: describeCallError(error, t),
          isError: true,
          testId: 'call-failed-notice'
        })
      }),
    [controls, t]
  )
  return null
}
