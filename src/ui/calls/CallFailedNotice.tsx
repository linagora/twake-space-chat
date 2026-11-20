import { useEffect } from 'react'

import { useChatApp } from '../chatAppContext'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { describeCallError } from './useCall'

/**
 * Says why the call could not open: the screen before the call is closed as
 * soon as the frame of Meet starts opening, so a failure has no dialog to
 * show it. Subscribes to the failures of the call controls in an Effect (the
 * subscription is outside React) and shows one error toast for each, which
 * stays until closed. The frame gives the code alone: a refusal reads without
 * its status (`describeCallError`). Draws nothing.
 * Used by: RoomsScreen
 */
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
