import { useState, type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type MeetingAnswer } from '@/application/ports/MeetingScheduler'

import { type MeetingEventEnd } from './MeetingEventDialog'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { MeetingEventDialog } from './lazyPanels'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

export interface MeetingAnswerFlow {
  answer: (answer: 'yes' | 'no') => void
  dialog: ReactElement | null
}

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
