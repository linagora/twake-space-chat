import { useState, type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type MeetingAnswer } from '@/application/ports/MeetingScheduler'

import { type MeetingEventEnd } from './MeetingEventDialog'
import { openTab, signInThenOpen } from './calendarTab'
import { useChatApp } from './chatAppContext'
import { MeetingEventDialog } from './lazyPanels'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

/** « Yes » or « No » of the card, and what it opens. */
export interface MeetingAnswerFlow {
  answer: (answer: 'yes' | 'no') => void
  /** The event in Calendar, open; null when closed. */
  dialog: ReactElement | null
}

/**
 * The answer of an invited reader to a meeting (D775): the event in Twake
 * Calendar in a dialog of Chat (`MeetingEventDialog`), with that answer.
 * Not signed in to the Twake SSO in this page, the click signs in first,
 * as « Schedule a meeting » does (hidden frame, then popup).
 *
 * How it works: tracks the answer at the click, then keeps which answer
 * the dialog is open with. When Calendar cannot show the event in Chat (no
 * OPEN intent, a failure, a refused sign-in), its page `calendarUrl` opens
 * in a tab instead; that tab is not opened by a click of the user, so a
 * browser that refuses it gets the link in an error toast (the host of the
 * app: it outlives the row of the message). Without a page of Calendar
 * (none, or on another site: any member writes the key), the toast says
 * it alone.
 *
 * @param calendarUrl - the event in Calendar, on the origin of its
 *   deployment; null otherwise
 *
 * Used by: MeetingMessage.
 */
export function useMeetingAnswer(
  roomId: string,
  meeting: { uid: string; title: string; start: string },
  calendarUrl: string | null
): MeetingAnswerFlow {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [partstat, setPartstat] = useState<MeetingAnswer | null>(null)
  const unavailable = (): void => {
    if (calendarUrl === null) notifyUnavailable(t, null)
    else
      openTab(Promise.resolve(calendarUrl), url => {
        notifyUnavailable(t, url)
      })
  }
  const end = (ending: MeetingEventEnd = 'closed'): void => {
    setPartstat(null)
    if (ending === 'unavailable') unavailable()
  }
  return {
    answer: answer => {
      const chosen = answer === 'yes' ? 'ACCEPTED' : 'DECLINED'
      app.tracking.trackUiAction({
        name: 'meeting_answer_opened',
        roomId,
        answer: answer === 'yes' ? 'accepted' : 'declined'
      })
      const scheduler = app.meetingScheduler
      if (!scheduler) return
      const open = (): void => {
        setPartstat(chosen)
      }
      if (scheduler.isSignedIn()) open()
      else signInThenOpen(scheduler, open, unavailable)
    },
    dialog: partstat ? (
      <MeetingEventDialog
        uid={meeting.uid}
        partstat={partstat}
        title={meeting.title}
        start={meeting.start}
        onClose={end}
      />
    ) : null
  }
}

/**
 * Calendar could not open here: an error toast, which stays until closed
 * (WCAG 2.2.1), with the page of the event one click away when there is one.
 */
function notifyUnavailable(t: Translate, url: string | null): void {
  showToast({
    message: t('meeting.unavailable'),
    isError: true,
    testId: 'meeting-unavailable',
    ...(url
      ? {
          action: close => (
            <Button
              component="a"
              href={url}
              target="_blank"
              rel="noopener"
              data-testid="meeting-open-calendar"
              onClick={close}
            >
              {t('meeting.openCalendar')}
            </Button>
          )
        }
      : {})
  })
}
