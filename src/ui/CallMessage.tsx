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

function statusOf(call: Call, t: Translate, lang: string): string {
  if (call.outcome === 'answered') {
    return formatCallDuration(call.durationMs ?? 0, lang)
  }
  return t(`chat.call.${call.outcome}`)
}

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

function arrowOf(call: Call, isOwn: boolean): 'out' | 'in' | 'missed' {
  if (isOwn) return 'out'
  return call.outcome !== 'missed' && call.outcome !== 'canceled'
    ? 'in'
    : 'missed'
}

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

export function CallMessage({
  roomId,
  call,
  message,
  isHighlighted,
  onOpenThread
}: {
  roomId: string
  call: Call
  message: Message
  isHighlighted?: boolean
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
