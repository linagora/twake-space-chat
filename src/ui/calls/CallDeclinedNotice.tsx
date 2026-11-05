import { useState, type ReactElement } from 'react'

import { Snackbar } from '@linagora/twake-mui'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'
import { useCallUpdates } from './useCall'

const SHOWN_MS = 6000

/** The direct call just ended because the other declined it (MSC4075). */
export function CallDeclinedNotice(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  const declined = controls?.declinedCalls() ?? 0
  const [seen, setSeen] = useState(0)
  if (declined === seen) return null
  return (
    <Snackbar
      open
      autoHideDuration={SHOWN_MS}
      onClose={() => {
        setSeen(declined)
      }}
      data-testid="call-declined-notice"
      message={t('call.declinedByOther')}
    />
  )
}
