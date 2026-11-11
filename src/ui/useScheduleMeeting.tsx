import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Button, Snackbar } from '@linagora/twake-mui'

import {
  meetingMessageText,
  newEventUrl,
  type MeetingAttendees
} from '@/domain/meeting'

import { type MeetingEnd } from './MeetingDialog'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { MeetingDialog } from './lazyPanels'
import { meetingAttendeesQuery } from './queries'
import { type Translate, useI18n } from './useI18n'

/** « Schedule a meeting » in the « + » of the composer, and what it opens. */
export interface ScheduleMeeting {
  /** The item of the « + »; absent without Twake Calendar. */
  action: { label: string; onClick: (event: MouseEvent) => void } | undefined
  /** The form of Calendar, open, and the link to it when a tab was refused. */
  dialog: ReactElement | null
}

/**
 * « Schedule a meeting » of a room (Dxxx), only with TWAKE_CALENDAR_URL: the
 * form of Twake Calendar in a dialog (`MeetingDialog`), a cozy-stack intent,
 * then, the event created, a message to the room through `send`, the
 * composer's. Without the stack of the workplace, or not signed in to the
 * Twake SSO in this page, `/newEvent` of Calendar opens in a tab instead,
 * as the composer of Twake Mail (D65).
 *
 * How it works: keeps whether the dialog is open, tracks its opening at the
 * click and its end with who it invited, and, when Calendar cannot show its
 * form in Chat (it failed, or did not show it in 30 s), opens `/newEvent`
 * in a tab. That tab is not opened by a click of the user: a browser that
 * refuses it gets a link instead, one click away.
 *
 * Used by: useRoomComposer.
 */
export function useScheduleMeeting(
  roomId: string,
  send: (text: string) => void
): ScheduleMeeting {
  const { t, lang } = useI18n()
  const { app, accountKey, userId, twakeCalendarUrl } = useChatApp()
  const queryClient = useQueryClient()
  const [isOpen, setIsOpen] = useState(false)
  const [refusedTab, setRefusedTab] = useState<string | null>(null)
  if (!twakeCalendarUrl) return { action: undefined, dialog: null }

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
      // The zone of the sender, when Calendar names none it knows
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
      send(meetingMessageText(ending.meeting, lang, timeZone))
    } else if (ending.outcome === 'unavailable') {
      openTab(Promise.resolve(formUrl(attendees.emails)), setRefusedTab)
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
        if (app.meetingScheduler?.isSignedIn()) {
          setIsOpen(true)
          return
        }
        // No form in Chat: Calendar's own page, the attendees read meanwhile
        const attendees = queryClient.query(
          meetingAttendeesQuery(app, queryClient, accountKey, roomId, userId)
        )
        openTab(
          attendees.then(({ emails }) => formUrl(emails)),
          setRefusedTab
        )
      }
    },
    dialog: (
      <>
        {isOpen ? <MeetingDialog roomId={roomId} onClose={end} /> : null}
        {refusedTab ? (
          <RefusedTabNotice
            t={t}
            url={refusedTab}
            onClose={() => {
              setRefusedTab(null)
            }}
          />
        ) : null}
      </>
    )
  }
}

/**
 * A tab of Calendar, opened now and sent to `url` once known: a tab opened
 * after a request, or without a click of the user, is blocked. A refused
 * one goes to `onRefused` with its address.
 */
function openTab(url: Promise<string>, onRefused: (url: string) => void): void {
  // Not `noopener`: the browser would then answer null, refused or not
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  void url.then(address => {
    if (tab) tab.location.href = address
    else onRefused(address)
    return address
  })
}

/** The form of Calendar one click away, when the browser refused its tab. */
function RefusedTabNotice({
  t,
  url,
  onClose
}: {
  t: Translate
  url: string
  onClose: () => void
}): ReactElement {
  return (
    <Snackbar
      open
      message={t('meeting.unavailable')}
      data-testid="meeting-tab-refused"
      onClose={onClose}
      action={
        <Button
          component="a"
          href={url}
          target="_blank"
          rel="noopener"
          data-testid="meeting-open-calendar"
          onClick={onClose}
        >
          {t('meeting.openCalendar')}
        </Button>
      }
    />
  )
}
