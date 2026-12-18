import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { useBreakpoints } from '@linagora/twake-mui'

import { type CreatedMeeting, type MeetingAttendees } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'
import { MeetingFormSkeleton } from '@/ds/MeetingFormSkeleton/MeetingFormSkeleton'

import { useChatApp } from './chatAppContext'
import { meetingAttendeesQuery } from './queries'
import { dismissToasts, showToast } from './toasts'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

export type MeetingEnd =
  | { outcome: 'created'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'unavailable' }

const ATTENDEES_TOAST = 'meeting-attendees'

const NOBODY: MeetingAttendees = { emails: [], missingCount: 0 }

export function MeetingDialog({
  roomId,
  onClose
}: {
  roomId: string
  onClose: (end?: MeetingEnd, attendees?: MeetingAttendees) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const { isMobile } = useBreakpoints()
  const { data: attendees } = useQuery(
    meetingAttendeesQuery(app, queryClient, accountKey, roomId, userId)
  )
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const finish = (end: MeetingEnd): void => {
    onClose(end, attendees ?? NOBODY)
  }
  const { isReady, isCrossHidden } = useIntentForm(
    app.meetingScheduler,
    container,
    attendees?.emails,
    (scheduler, box, emails, events) =>
      scheduler.schedule(box, { attendees: emails }, events),
    {
      result: meeting => {
        finish(
          meeting ? { outcome: 'created', meeting } : { outcome: 'cancelled' }
        )
      },
      unavailable: () => {
        finish({ outcome: 'unavailable' })
      }
    }
  )
  const isBookUnreadable = attendees?.isBookUnreadable === true
  useEffect(() => {
    if (!isBookUnreadable) return undefined
    showToast({
      message: t('meeting.attendeesUnavailable'),
      testId: 'meeting-attendees-unavailable',
      isError: true,
      kind: ATTENDEES_TOAST
    })
    return () => {
      dismissToasts(ATTENDEES_TOAST)
    }
  }, [isBookUnreadable, t])
  return (
    <IntentDialog
      open
      name="meeting"
      title={t('meeting.schedule')}
      error={null}
      onClose={() => {
        finish({ outcome: 'cancelled' })
      }}
      onContainer={setContainer}
      isClosedByService={isReady}
      closeButton={{
        label: t('common.close'),
        isShown: !isCrossHidden,
        isOverSkeleton: !isReady
      }}
      loadingLabel={isReady ? undefined : t('common.loading')}
      placeholder={
        isReady ? null : (
          <MeetingFormSkeleton
            data-testid="meeting-skeleton"
            isMobile={isMobile}
          />
        )
      }
    />
  )
}
