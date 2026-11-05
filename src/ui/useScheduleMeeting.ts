import { newEventUrl } from '@/domain/meeting'

import { useChatApp } from './chatAppContext'

/**
 * Opens the form of Twake Calendar for a new event, with the other members of
 * the room invited (D575); null without Twake Calendar.
 */
export function useScheduleMeeting(
  roomId: string,
  onTabRefused: () => void
): (() => void) | null {
  const { app, userId, twakeCalendarUrl } = useChatApp()
  if (!twakeCalendarUrl) return null
  return () => {
    // During the click: a tab opened after a request is blocked
    const tab = window.open('', '_blank')
    if (!tab) {
      onTabRefused()
      return
    }
    tab.opener = null
    void app.members
      .fetchMeetingAttendees(roomId, userId)
      .catch(() => ({ emails: [], missingCount: 0 }))
      .then(({ emails, missingCount }) => {
        tab.location.href = newEventUrl(twakeCalendarUrl, emails)
        app.tracking.trackUiAction({
          name: 'meeting_form_opened',
          attendeeCount: emails.length,
          missingCount,
          input: 'pointer'
        })
        return undefined
      })
  }
}
