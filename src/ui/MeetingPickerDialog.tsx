import { useState, type ReactElement } from 'react'

import { type CreatedMeeting } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

export type MeetingPickEnd =
  | { outcome: 'picked'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'unavailable' }

export function MeetingPickerDialog({
  onClose
}: {
  onClose: (end?: MeetingPickEnd) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const { isReady, isCrossHidden } = useIntentForm(
    app.meetingScheduler,
    container,
    null,
    (scheduler, box, _input, events) => scheduler.pickEvent(box, events),
    {
      result: meeting => {
        onClose(
          meeting ? { outcome: 'picked', meeting } : { outcome: 'cancelled' }
        )
      },
      unavailable: () => {
        onClose({ outcome: 'unavailable' })
      }
    }
  )
  return (
    <IntentDialog
      open
      name="meeting"
      title={t('meeting.pick')}
      error={null}
      onClose={() => {
        onClose({ outcome: 'cancelled' })
      }}
      onContainer={setContainer}
      isClosedByService={isReady}
      closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
    />
  )
}
