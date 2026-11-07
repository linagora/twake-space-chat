import { useState, type ReactElement } from 'react'

import { Button, Snackbar } from '@linagora/twake-mui'

import { meetingMessageText } from '@/domain/calendarEmbed'
import { newEventUrl, type MeetingAttendees } from '@/domain/meeting'

import { type MeetingEnd } from './MeetingDialog'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { MeetingDialog } from './lazyPanels'
import { useI18n } from './useI18n'

/** « Schedule a meeting » in the « + » of the composer, and what it opens. */
export interface ScheduleMeeting {
  /** The item of the « + »; absent without Twake Calendar. */
  action: { label: string; onClick: (event: MouseEvent) => void } | undefined
  /** The form of Calendar, open, and the link to it when a tab was refused. */
  dialog: ReactElement | null
}

/**
 * « Schedule a meeting » of a room (Dxxx), only with TWAKE_CALENDAR_URL: the
 * form of Twake Calendar in a dialog (`MeetingDialog`), then, the event
 * created, a message to the room through `send`, the composer's.
 *
 * How it works: keeps whether the dialog is open, tracks its opening at the
 * click and its end with who it invited, and, when Calendar cannot
 * show its form in Chat (it wants a sign-in, or never answered), opens
 * `/newEvent` in a tab. That tab is not opened by a click of the user: a
 * browser that refuses it gets a link instead, one click away.
 *
 * Used by: useRoomComposer.
 */
export function useScheduleMeeting(
  roomId: string,
  send: (text: string) => void
): ScheduleMeeting {
  const { t, lang } = useI18n()
  const { app, twakeCalendarUrl } = useChatApp()
  const [isOpen, setIsOpen] = useState(false)
  const [refusedTab, setRefusedTab] = useState<string | null>(null)
  if (!twakeCalendarUrl) return { action: undefined, dialog: null }

  const openTab = (url: string): void => {
    // Not `noopener`: the browser would then answer null, refused or not
    const tab = window.open(url, '_blank')
    if (tab) tab.opener = null
    else setRefusedTab(url)
  }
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
      // The zone of the sender, when Calendar names none it knows
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
      send(meetingMessageText(ending.meeting, lang, timeZone))
    } else if (ending.outcome !== 'cancelled') {
      openTab(newEventUrl(twakeCalendarUrl, attendees.emails))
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
        setIsOpen(true)
      }
    },
    dialog: (
      <>
        {isOpen ? (
          <MeetingDialog
            roomId={roomId}
            calendarUrl={twakeCalendarUrl}
            onClose={end}
          />
        ) : null}
        {refusedTab ? (
          <Snackbar
            open
            message={t('meeting.unavailable')}
            data-testid="meeting-tab-refused"
            onClose={() => {
              setRefusedTab(null)
            }}
            action={
              <Button
                component="a"
                href={refusedTab}
                target="_blank"
                rel="noopener"
                onClick={() => {
                  setRefusedTab(null)
                }}
              >
                {t('meeting.openCalendar')}
              </Button>
            }
          />
        ) : null}
      </>
    )
  }
}
