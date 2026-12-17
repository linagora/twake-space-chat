import { useEffect, useEffectEvent, useState, type ReactElement } from 'react'

import {
  type MeetingAnswer,
  type MeetingScheduler
} from '@/application/ports/MeetingScheduler'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

export type MeetingEventEnd = 'closed' | 'unavailable'

export function MeetingEventDialog({
  uid,
  partstat,
  title,
  start,
  onClose
}: {
  uid: string
  partstat: MeetingAnswer
  title: string
  start: string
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
      closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
    />
  )
}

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
