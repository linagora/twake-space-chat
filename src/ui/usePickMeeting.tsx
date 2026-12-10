import { useState, type ReactElement } from 'react'

import { type AnnouncedMeeting } from '@/domain/meeting'

import { type MeetingPickEnd } from './MeetingPickerDialog'
import { useChatApp } from './chatAppContext'
import { signInThenOpen } from './intentTab'
import { MeetingPickerDialog } from './lazyPanels'
import { showToast } from './toasts'
import { useAnnounceMeeting } from './useAnnounceMeeting'
import { useI18n } from './useI18n'

/**
 * « Pick from my calendar » of a room: the list of the events of Twake
 * Calendar in a dialog (`MeetingPickerDialog`, the intent PICK), then, the
 * event picked, a series too, a message to the room through `send`, the same
 * as for a new meeting (`useAnnounceMeeting`).
 *
 * How it works: keeps whether the dialog is open. Not signed in to the Twake
 * SSO, the click signs in first (`signInThenOpen`, within the click, or the
 * popup is blocked). Closed without a choice: nothing. When Calendar cannot
 * show the list (a stack without PICK) or the sign-in fails: an error toast,
 * and never the creation form in a tab.
 *
 * Used by: RoomMeetings (« Associate a meeting »).
 *
 * @returns `onPick` to call from the click; absent without a scheduler
 */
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
