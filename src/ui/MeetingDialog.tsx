import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { Snackbar } from '@linagora/twake-mui'

import { type CreatedMeeting, type MeetingAttendees } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { ToastClose } from './ToastClose'
import { useChatApp } from './chatAppContext'
import { meetingAttendeesQuery } from './queries'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

/** How the form ended; `unavailable` goes on in a tab of Calendar. */
export type MeetingEnd =
  | { outcome: 'created'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'unavailable' }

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
  return (
    <>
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
        closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
        // The members first: never an empty form that fills afterwards
        loadingLabel={attendees ? undefined : t('common.loading')}
      />
      {/* After the dialog, so that the dialog does not hide it */}
      {attendees?.isBookUnreadable ? <AttendeesNotice /> : null}
    </>
  )
}

/**
 * ToM could not give the address book: the form opened without attendees.
 * An error, so it stays until closed (WCAG 2.2.1). On the body, beside the
 * dialog: inline, the toast would be in the part of the page the open
 * dialog hides from assistive technology. Used by: MeetingDialog.
 */
function AttendeesNotice(): ReactElement | null {
  const { t } = useI18n()
  const [isClosed, setIsClosed] = useState(false)
  if (isClosed) return null
  const close = (): void => {
    setIsClosed(true)
  }
  return createPortal(
    <Snackbar
      open
      message={t('meeting.attendeesUnavailable')}
      data-testid="meeting-attendees-unavailable"
      onClose={close}
      action={<ToastClose onClose={close} />}
    />,
    document.body
  )
}
