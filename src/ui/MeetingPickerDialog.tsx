import { useState, type ReactElement } from 'react'

import { type CreatedMeeting } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

/** How the list ended; `unavailable`: Calendar could not show it. */
export type MeetingPickEnd =
  | { outcome: 'picked'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'unavailable' }

/**
 * « Pick from my calendar »: the list of the events of Twake Calendar, the
 * cozy-stack intent `PICK io.cozy.calendar.events`, in a dialog of Chat.
 *
 * How it works: `useIntentForm` asks the port `MeetingScheduler` for the list
 * in the box of the dialog, and removes it when the dialog goes. The first
 * end reaches `onClose`. Once Calendar shows its list, only its own close
 * ends it, as for the form of a new event (`MeetingDialog`).
 *
 * Used by: usePickMeeting, lazily.
 */
export function MeetingPickerDialog({
  onClose
}: {
  /** Without an end (the panel failed to load): cancelled. */
  onClose: (end?: MeetingPickEnd) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  // The list takes no input: null, not "not read yet"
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
