import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'

import { Snackbar } from '@linagora/twake-mui'

import {
  embedNewEventUrl,
  readCalendarMessage,
  type CalendarMessage,
  type CreatedMeeting
} from '@/domain/calendarEmbed'
import { type MeetingAttendees } from '@/domain/meeting'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { ToastClose } from './ToastClose'
import { useChatApp } from './chatAppContext'
import { meetingAttendeesQuery } from './queries'
import { useI18n } from './useI18n'

/** How long Calendar has to say `ready` once its frame loaded. */
const NO_ANSWER_MS = 10_000

/** How the form ended; the last two go on in a tab of Calendar. */
export type MeetingEnd =
  | { outcome: 'created'; meeting: CreatedMeeting }
  | { outcome: 'cancelled' | 'login_required' | 'no_answer' }

/** Who the form invited; nobody when it ended before the members were read. */
const NOBODY: MeetingAttendees = { emails: [], missingCount: 0 }

// The page of Chat, never the overlay of Twake Space the theme sends every
// dialog to (D111): Calendar greets only its `window.parent`, which must be
// the window that says hello (Dxxx)
const inChatPage = (): HTMLElement => document.body

/**
 * « Schedule a meeting » (Dxxx): the form of Twake Calendar for a new event,
 * framed in a dialog of Chat, the other members of the room as attendees.
 *
 * How it works: reads the attendees (TanStack Query, a progress bar until
 * then), frames `/embed/newEvent` with them, and talks with the frame by
 * `postMessage` (`useCalendarFrame`). The first end of the form reaches
 * `onClose`, with who it invited, which does the rest: send the message,
 * open a tab; any later one (a `closed` after `event-created`) is dropped.
 * Once Calendar is ready, only its own close ends it: a click beside the
 * dialog would lose what is being written. When ToM could not give the
 * address book, the form opens without attendees and a toast says so.
 *
 * Used by: useScheduleMeeting (the « + » of the composer), lazily.
 */
export function MeetingDialog({
  roomId,
  calendarUrl,
  onClose
}: {
  roomId: string
  /** TWAKE_CALENDAR_URL. */
  calendarUrl: string
  /** Without an end (the panel failed to load): cancelled, nobody invited. */
  onClose: (end?: MeetingEnd, attendees?: MeetingAttendees) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const { data: attendees } = useQuery(
    meetingAttendeesQuery(app, queryClient, accountKey, roomId, userId)
  )
  // Calendar may post an end, then another (`closed` right after
  // `event-created`) before the dialog unmounts: one end only
  const hasEnded = useRef(false)
  const finish = (end: MeetingEnd): void => {
    if (hasEnded.current) return
    hasEnded.current = true
    onClose(end, attendees ?? NOBODY)
  }
  const frame = useCalendarFrame(calendarUrl, message => {
    finish(endOf(message))
  })
  const title = t('meeting.schedule')
  const [isNoticeClosed, setIsNoticeClosed] = useState(false)
  const closeNotice = (): void => {
    setIsNoticeClosed(true)
  }
  const dialog = (
    <IntentDialog
      open
      name="meeting"
      title={title}
      error={null}
      container={inChatPage}
      onClose={() => {
        finish({ outcome: 'cancelled' })
      }}
      isClosedByService={frame.isReady}
      // Calendar draws its own once ready
      closeButton={{ label: t('common.close'), isShown: !frame.isReady }}
      // The members first: never an empty form that fills afterwards
      loadingLabel={attendees ? undefined : t('common.loading')}
    >
      {attendees ? (
        <iframe
          ref={frame.ref}
          src={embedNewEventUrl(calendarUrl, attendees.emails)}
          title={title}
          onLoad={frame.onLoad}
        />
      ) : null}
    </IntentDialog>
  )
  // On the body, beside the dialog: inline, the toast would be in the part of
  // the page the open dialog hides from assistive technology. Mounted once the
  // book failed, after the dialog, so the dialog does not hide it either
  const notice =
    attendees?.isBookUnreadable && !isNoticeClosed
      ? createPortal(
          <Snackbar
            open
            // An error stays until closed (WCAG 2.2.1)
            message={t('meeting.attendeesUnavailable')}
            data-testid="meeting-attendees-unavailable"
            onClose={closeNotice}
            action={<ToastClose onClose={closeNotice} />}
          />,
          inChatPage()
        )
      : null
  return (
    <>
      {dialog}
      {notice}
    </>
  )
}

/** The end a message of the frame of Calendar means. */
function endOf(message: FrameEnd): MeetingEnd {
  if (message.kind === 'event-created') {
    return { outcome: 'created', meeting: message.event }
  }
  return { outcome: OUTCOMES[message.kind] }
}

/** A message of the frame that ends the form. */
type FrameEnd =
  Exclude<CalendarMessage, { kind: 'ready' }> | { kind: 'no-answer' }

const OUTCOMES = {
  closed: 'cancelled',
  'login-required': 'login_required',
  'no-answer': 'no_answer'
} as const

/**
 * The talk with the frame of Calendar, as agreed with it: Chat says hello on
 * each load and on `ready`, at the origin of Calendar only; a message counts
 * only from that frame and that origin. No `ready` 10 s after a load (the
 * route missing, a CSP refusal, the frame gone to the SSO once its session
 * ended) is told as `no-answer`.
 *
 * How it works: one Effect listens to the `message` events of the window
 * (an outside system); `useEffectEvent` gives it the latest `onMessage`
 * without subscribing again. Each page of the frame says `ready` once, before
 * or after its `load`: the frame is ready while the `ready`s counted keep up
 * with the loads, so a page loaded after it (another page, no `ready`) gives
 * back the close button of Chat and arms the 10 s again. The timer is an
 * Effect of the loads counted, stopped once Calendar is ready.
 */
function useCalendarFrame(
  calendarUrl: string,
  /** Every message but `ready`, which this hook answers. */
  onMessage: (message: FrameEnd) => void
): {
  ref: RefObject<HTMLIFrameElement | null>
  isReady: boolean
  onLoad: () => void
} {
  const ref = useRef<HTMLIFrameElement>(null)
  const [readyCount, setReadyCount] = useState(0)
  const [loadCount, setLoadCount] = useState(0)
  // ponytail: one `ready` per page, as agreed; a page saying it twice would
  // count as the next one ready too
  const isReady = readyCount > 0 && readyCount >= loadCount
  const origin = new URL(calendarUrl).origin
  const receive = useEffectEvent((event: MessageEvent) => {
    const message = readFrameMessage(event, ref.current, origin)
    if (message === null) return
    if (message.kind !== 'ready') {
      onMessage(message)
      return
    }
    setReadyCount(count => count + 1)
    greet(ref.current, origin)
  })
  const noAnswer = useEffectEvent(() => {
    onMessage({ kind: 'no-answer' })
  })
  useEffect(() => {
    const listener = (event: MessageEvent): void => {
      receive(event)
    }
    window.addEventListener('message', listener)
    return () => {
      window.removeEventListener('message', listener)
    }
  }, [])
  useEffect(() => {
    if (loadCount === 0 || isReady) return
    const timer = setTimeout(() => {
      noAnswer()
    }, NO_ANSWER_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [loadCount, isReady])
  return {
    ref,
    isReady,
    onLoad: () => {
      greet(ref.current, origin)
      setLoadCount(count => count + 1)
    }
  }
}

/** Hello to the frame, at the origin of Calendar only. */
function greet(frame: HTMLIFrameElement | null, origin: string): void {
  frame?.contentWindow?.postMessage({ type: 'twake-calendar:hello' }, origin)
}

/** A message of the frame of Calendar; null from another window or origin. */
function readFrameMessage(
  event: MessageEvent,
  frame: HTMLIFrameElement | null,
  origin: string
): CalendarMessage | null {
  const target = frame?.contentWindow
  if (!target || event.source !== target || event.origin !== origin) return null
  return readCalendarMessage(event.data)
}
