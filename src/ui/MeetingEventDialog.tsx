import { useEffect, useEffectEvent, useState, type ReactElement } from 'react'

import {
  type MeetingAnswer,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** How the event closed; `unavailable` goes on in a tab of Calendar. */
export type MeetingEventEnd = 'closed' | 'unavailable'

/**
 * The answer of an invited reader to a meeting (Dxxx): the event in Twake
 * Calendar, the cozy-stack intent `OPEN io.cozy.calendar.events`, in a
 * dialog of Chat, which sends `partstat` first and shows every reply.
 *
 * How it works: one Effect asks the port `MeetingScheduler` for the event
 * in the box of the dialog, an outside system, and removes it when the
 * dialog goes; `useEffectEvent` gives it the latest `onClose` without
 * asking again. The first end reaches `onClose`; the answer Calendar gives
 * back is not kept (it would live in this page only). Once Calendar shows
 * the event, only its own close ends it. Inside Twake Space the dialog is
 * on its overlay, as every intent (D111, D158).
 *
 * Used by: useMeetingAnswer (the « Yes » / « No » of MeetingMessage), lazily.
 */
export function MeetingEventDialog({
  uid,
  partstat,
  title,
  start,
  onClose
}: {
  uid: string
  partstat: MeetingAnswer
  /** The title of the meeting: names the dialog, and Calendar checks it. */
  title: string
  /** Its start, ISO 8601: Calendar checks it before it answers. */
  start: string
  /** Without an end (the panel failed to load): closed. */
  onClose: (end?: MeetingEventEnd) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [isCrossHidden, setIsCrossHidden] = useState(false)
  const end = useEffectEvent(onClose)
  useEffect(() => {
    const scheduler = app.meetingScheduler
    if (!scheduler || !container) return
    return openEvent(
      scheduler,
      container,
      { uid, partstat, title, start },
      {
        onReady: () => {
          setIsReady(true)
        },
        onHideCross: () => {
          setIsCrossHidden(true)
        },
        onEnd: ending => {
          end(ending)
        }
      }
    )
  }, [app.meetingScheduler, container, uid, partstat, title, start])
  return (
    <IntentDialog
      open
      name="meeting"
      title={title}
      error={null}
      onClose={() => {
        onClose('closed')
      }}
      onContainer={setContainer}
      isClosedByService={isReady}
      // Calendar draws its own when it says so
      closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
    />
  )
}

/**
 * Shows the event in `container` and tells what came of it, until the
 * returned stop: after it, nothing more is told (the port's stop may leave
 * its promise pending, or settle it later).
 */
function openEvent(
  scheduler: MeetingScheduler,
  container: HTMLElement,
  request: {
    uid: string
    partstat: MeetingAnswer
    title: string
    start: string
  },
  on: {
    onReady: () => void
    onHideCross: () => void
    onEnd: (end: MeetingEventEnd) => void
  }
): () => void {
  let isCurrent = true
  // What Calendar tells reaches the dialog only while it is open
  const whileCurrent =
    (tell: () => void): (() => void) =>
    () => {
      if (isCurrent) tell()
    }
  scheduler
    .openEvent(container, request, {
      onReady: whileCurrent(on.onReady),
      onHideCross: whileCurrent(on.onHideCross)
    })
    .then(
      whileCurrent(() => {
        on.onEnd('closed')
      })
    )
    .catch(
      whileCurrent(() => {
        on.onEnd('unavailable')
      })
    )
  return () => {
    isCurrent = false
    scheduler.stop()
  }
}
