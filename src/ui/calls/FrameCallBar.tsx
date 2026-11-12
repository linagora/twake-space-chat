import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { FrameBar } from '@/ds/CallFrame/CallFrame'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'

/**
 * The way out of a call drawn by the page of Meet in a frame (D664): Leave,
 * and Detach where the screen has a window to send the call to. Chat draws it
 * itself, outside the frame, because the buttons of Meet are not guaranteed to
 * be in sight in a small frame.
 *
 * How it works: two plain buttons that call the same use case as the native
 * call view (`callControls?.leave`); `onDetach` absent means no Detach button.
 *
 * Used by: CallSurface.
 */
export function FrameCallBar({
  onDetach
}: {
  onDetach?: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <FrameBar>
      {onDetach ? (
        <Button variant="outlined" data-testid="call-detach" onClick={onDetach}>
          {t('call.detach')}
        </Button>
      ) : null}
      <Button
        variant="contained"
        color="error"
        data-testid="leave-call"
        onClick={() => {
          void app.calls.callControls?.leave('pointer')
        }}
      >
        {t('call.leave')}
      </Button>
    </FrameBar>
  )
}
