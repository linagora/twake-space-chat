import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { CalendarEventSkeleton } from '@linagora/twake-app-skeleton/calendar'
import { useBreakpoints } from '@linagora/twake-mui'

import { type CreatedMeeting, type MeetingAttendees } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { meetingAttendeesQuery } from './queries'
import { dismissToasts, showToast } from './toasts'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

/** How the form ended; `unavailable` goes on in a tab of Calendar. */
export type MeetingEnd =
  | { outcome: 'created'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'unavailable' }

/** Kind of the toast that says the address book could not be read. */
const ATTENDEES_TOAST = 'meeting-attendees'

/** Who the form invited; nobody when it ended before the members were read. */
const NOBODY: MeetingAttendees = { emails: [], missingCount: 0 }

/**
 * « Schedule a meeting » (D672): the form of Twake Calendar for a new event,
 * the cozy-stack intent `CREATE io.cozy.calendar.events`, in a dialog of
 * Chat, the other members of the room as attendees.
 *
 * How it works: reads the attendees (TanStack Query, a progress bar until
 * then), then `useIntentForm` asks the port `MeetingScheduler` for the form
 * in the box of the dialog, and removes it when the dialog goes. The first end
 * reaches `onClose`, with who it invited, which does the rest: send the
 * message, open a tab. Once Calendar shows its form, only its own close
 * ends it: a click beside the dialog or Escape would lose what is being
 * written. When ToM could not give the address book, the form opens
 * without attendees and a toast says so. Inside Twake Space the dialog is
 * on its overlay, as every intent (D111, D158).
 *
 * Used by: useScheduleMeeting (the « + » of the composer), lazily.
 */
export function MeetingDialog({
  roomId,
  onClose
}: {
  roomId: string
  /** Without an end (the panel failed to load): cancelled, nobody invited. */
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
  // One end only: the first unmounts the dialog, whose form then tells
  // nothing more (`openForm`)
  const finish = (end: MeetingEnd): void => {
    onClose(end, attendees ?? NOBODY)
  }
  // The emails keep their identity while the dialog is open (TanStack
  // Query, read once): the form is asked for once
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
  // ToM could not give the address book: an error toast (D636), which stays
  // until closed and leaves with the dialog. A synchronisation with the toast
  // host, outside React: hence an Effect.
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
      // Calendar draws its own when it says so
      closeButton={{
        label: t('common.close'),
        isShown: !isCrossHidden,
        isOverSkeleton: !isReady
      }}
      // For assistive technologies: the skeleton is hidden from them
      loadingLabel={isReady ? undefined : t('common.loading')}
      // From the opening, the members being read included: never an empty
      // form that fills afterwards
      placeholder={
        isReady ? null : (
          <CalendarEventSkeleton
            data-testid="meeting-skeleton"
            isMobile={isMobile}
            labels={{
              heading: t('meeting.form.heading'),
              title: t('meeting.form.title'),
              repeat: t('meeting.form.repeat'),
              participants: t('meeting.form.participants'),
              videoConference: t('meeting.form.videoConference'),
              description: t('meeting.form.description'),
              attachment: t('meeting.form.attachment'),
              location: t('meeting.form.location'),
              calendar: t('meeting.form.calendar'),
              moreOptions: t('meeting.form.moreOptions'),
              save: t('meeting.form.save')
            }}
          />
        )
      }
    />
  )
}
