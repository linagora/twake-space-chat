import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { FrameBar } from '@/ds/CallFrame/CallFrame'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'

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
