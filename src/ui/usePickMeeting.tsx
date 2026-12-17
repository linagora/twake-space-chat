import { useState, type ReactElement } from 'react'

import { type AnnouncedMeeting } from '@/domain/meeting'

import { type MeetingPickEnd } from './MeetingPickerDialog'
import { useChatApp } from './chatAppContext'
import { signInThenOpen } from './intentTab'
import { MeetingPickerDialog } from './lazyPanels'
import { showToast } from './toasts'
import { useAnnounceMeeting } from './useAnnounceMeeting'
import { useI18n } from './useI18n'

export function usePickMeeting(
  send: (text: string, meeting: AnnouncedMeeting) => void
): { onPick: (() => void) | undefined; dialog: ReactElement | null } {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isOpen, setIsOpen] = useState(false)
  const announce = useAnnounceMeeting(send)
  const scheduler = app.meetingScheduler
  if (!scheduler) return { onPick: undefined, dialog: null }

  const failed = (): void => {
    showToast({
      message: t('meeting.unavailable'),
      isError: true,
      testId: 'meeting-pick-failed'
    })
  }
  const end = (ending: MeetingPickEnd = { outcome: 'cancelled' }): void => {
    setIsOpen(false)
    if (ending.outcome === 'picked') announce(ending.meeting)
    if (ending.outcome === 'unavailable') failed()
  }
  return {
    onPick: () => {
      if (scheduler.isSignedIn()) setIsOpen(true)
      else {
        signInThenOpen(
          scheduler,
          () => {
            setIsOpen(true)
          },
          failed
        )
      }
    },
    dialog: isOpen ? <MeetingPickerDialog onClose={end} /> : null
  }
}
