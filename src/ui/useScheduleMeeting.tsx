import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  type AnnouncedMeeting,
  newEventUrl,
  type MeetingAttendees
} from '@/domain/meeting'

import { type MeetingEnd } from './MeetingDialog'
import { showRefusedTab } from './RefusedTabNotice'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { MeetingDialog } from './lazyPanels'
import { meetingAttendeesQuery } from './queries'
import { useAnnounceMeeting } from './useAnnounceMeeting'
import { useI18n } from './useI18n'

export interface ScheduleMeeting {
  action: { label: string; onClick: (event: MouseEvent) => void } | undefined
  dialog: ReactElement | null
}

export function useScheduleMeeting(
  roomId: string,
  send: (text: string, meeting: AnnouncedMeeting) => void
): ScheduleMeeting {
  const { t } = useI18n()
  const { app, accountKey, userId, twakeCalendarUrl } = useChatApp()
  const announce = useAnnounceMeeting(send)
  const queryClient = useQueryClient()
  const [isOpen, setIsOpen] = useState(false)
  if (!twakeCalendarUrl) return { action: undefined, dialog: null }

  const refused = (url: string): void => {
    showRefusedTab({
      message: t('meeting.unavailable'),
      openLabel: t('meeting.openCalendar'),
      testId: 'meeting-tab-refused',
      linkTestId: 'meeting-open-calendar',
      url
    })
  }
  const formUrl = (emails: readonly string[]): string =>
    newEventUrl(twakeCalendarUrl, emails)
  const end = (
    ending: MeetingEnd = { outcome: 'cancelled' },
    attendees: MeetingAttendees = { emails: [], missingCount: 0 }
  ): void => {
    setIsOpen(false)
    app.tracking.trackUiAction({
      name: 'meeting_form_closed',
      outcome: ending.outcome,
      attendeeCount: attendees.emails.length,
      missingCount: attendees.missingCount
    })
    if (ending.outcome === 'created') {
      announce(ending.meeting)
    } else if (ending.outcome === 'unavailable') {
      openTab(Promise.resolve(formUrl(attendees.emails)), refused)
    }
  }
  return {
    action: {
      label: t('meeting.schedule'),
      onClick: event => {
        app.tracking.trackUiAction({
          name: 'meeting_form_opened',
          input: inputOf(event)
        })
        const scheduler = app.meetingScheduler
        if (scheduler?.isSignedIn()) {
          setIsOpen(true)
          return
        }
        const attendees = queryClient.query(
          meetingAttendeesQuery(app, queryClient, accountKey, roomId, userId)
        )
        const tabOfForm = (): void => {
          openTab(
            attendees.then(({ emails }) => formUrl(emails)),
            refused
          )
        }
        if (scheduler) {
          signInThenOpen(
            scheduler,
            () => {
              setIsOpen(true)
            },
            tabOfForm
          )
        } else {
          tabOfForm()
        }
      }
    },
    dialog: isOpen ? <MeetingDialog roomId={roomId} onClose={end} /> : null
  }
}
