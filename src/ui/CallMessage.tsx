import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { CallLine } from '@/ds/CallLine/CallLine'

import { MessageThreadCard } from './MessageThreadCard'
import { usePreCall } from './calls/CallEntry'
import { useIsInCall } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatCallDuration, formatTime } from './format'
import { roomListQuery } from './queries'
import { useIsReadOnly } from './takeOver'
import { type Translate, useI18n } from './useI18n'

type Call = NonNullable<Message['call']>

/** The status line of a call: its outcome, or the duration of an answered one. */
function statusOf(call: Call, t: Translate, lang: string): string {
  if (call.outcome === 'answered') {
    return formatCallDuration(call.durationMs ?? 0, lang)
  }
  return t(`chat.call.${call.outcome}`)
}

/** « Bob started a call » for a call started without ringing, else its kind. */
function titleOf(call: Call, message: Message, t: Translate): string {
  if (!call.isQuiet) {
    return t(`chat.call.${call.direction}${call.isVideo ? 'Video' : ''}`)
  }
  return message.isOwn
    ? t('chat.call.startedByYou')
    : t('chat.call.startedBy', { name: message.senderName })
}

function toneOf(outcome: Call['outcome']): 'error' | 'success' | 'muted' {
  if (outcome === 'ended') return 'muted'
  return outcome === 'ongoing' || outcome === 'answered' ? 'success' : 'error'
}

/** The arrow: the user's own call, a received one answered or going on, or missed. */
function arrowOf(call: Call, isOwn: boolean): 'out' | 'in' | 'missed' {
  if (isOwn) return 'out'
  return call.outcome !== 'missed' && call.outcome !== 'canceled'
    ? 'in'
    : 'missed'
}

/**
 * « Join » of the card of a call that goes on, for a reader not in it.
 *
 * How it works: it opens the screen before the call of the room, the one the
 * call button of the room header opens (`usePreCall`), so there is a single
 * way to join. `useIsInCall` subscribes to the call controls
 * (useSyncExternalStore): the button goes as soon as the user is in the call.
 * `isDirect` is the one of the room: a quiet call card also lives in a direct
 * room.
 *
 * Used by: CallMessage.
 */
function useJoinOngoing(
  roomId: string,
  isGoingOn: boolean,
  isDirect: boolean
): {
  join: { label: string; onClick: () => void } | undefined
  dialog: ReactElement | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isInCall = useIsInCall(roomId)
  const preCall = usePreCall(roomId, isDirect, true)
  const isReadOnly = useIsReadOnly(roomId)
  const canJoin =
    isGoingOn && !!app.calls.callControls && !isInCall && !isReadOnly
  return {
    join: canJoin
      ? { label: t('chat.call.join'), onClick: preCall.open }
      : undefined,
    dialog: preCall.dialog
  }
}

/**
 * A call is one bubble with nothing to act on (Clément, 2026-11-13; D682):
 * no author, no menu, no reactions. The root of a call thread (D105) is that
 * bubble too, with the card of its thread under it and, while the call goes
 * on, « Join » (Clément, 2026-11-25).
 *
 * How it works: it puts the words of the reader on the `CallLine` of the
 * design system; the outcome (ongoing, answered, missed, canceled) comes with
 * the message.
 *
 * Used by: MessageItem.
 */
export function CallMessage({
  roomId,
  call,
  message,
  isHighlighted,
  onOpenThread
}: {
  roomId: string
  /** `message.call`, set. */
  call: Call
  message: Message
  isHighlighted?: boolean
  /** Absent inside a thread: no card of the thread. */
  onOpenThread?: (threadId: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const display = useDisplayPreferences()
  const { thread } = message
  const isGoingOn = call.outcome === 'ongoing'
  const { app, accountKey } = useChatApp()
  const { data: isDirect = false } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms =>
      rooms.find(entry => entry.room.id === roomId)?.room.kind === 'direct'
  })
  const { join, dialog } = useJoinOngoing(roomId, isGoingOn, isDirect)
  return (
    <>
      <CallLine
        anchorId={`message-${message.id}`}
        isHighlighted={isHighlighted}
        isDense={display.density === 'compact'}
        isOwn={message.isOwn}
        isVideo={call.isVideo}
        direction={arrowOf(call, message.isOwn)}
        title={titleOf(call, message, t)}
        status={statusOf(call, t, lang)}
        tone={toneOf(call.outcome)}
        time={formatTime(message.sentAt, lang, display.clock)}
        join={join}
        isFlat={display.bubbleAlign === 'left'}
      >
        {thread && onOpenThread ? (
          <MessageThreadCard thread={thread} onOpenThread={onOpenThread} />
        ) : null}
      </CallLine>
      {dialog}
    </>
  )
}
