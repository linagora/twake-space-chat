import { useEffect, useRef } from 'react'

import { useChatApp } from '../chatAppContext'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { useCallUpdates } from './useCall'

export function CallDeclinedNotice(): null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  const declined = controls?.declinedCalls() ?? 0
  const said = useRef(0)
  useEffect(() => {
    const isNew = declined > said.current
    said.current = declined
    if (!isNew) return
    showToast({
      message: t('call.declinedByOther'),
      testId: 'call-declined-notice'
    })
  }, [declined, t])
  return null
}
