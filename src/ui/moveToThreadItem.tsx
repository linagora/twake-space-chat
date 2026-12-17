import { useRef, useState, type ReactElement } from 'react'

import { Icon, Moveto } from '@linagora/twake-icons'

import { type MoveToThreadResult } from '@/application/useCases/moveToThread'
import { type Message } from '@/domain/message'
import { canMoveToThread, movesWithItsQuote } from '@/domain/moveToThread'
import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'

import { notifyMessageFailed } from './MessageDialogs'
import { MoveToThreadDialog } from './MoveToThreadDialog'
import { useChatApp } from './chatAppContext'
import { type Translate, useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'

export function useMoveToThread(
  roomId: string,
  message: Message,
  actions: MessageActions | undefined,
  onOpenThread: ((threadId: string) => void) | undefined
): {
  onMove: ((event: MouseEvent, trigger: HTMLElement | null) => void) | undefined
  dialog: ReactElement | null
  isHeld: boolean
} {
  const { app } = useChatApp()
  const { t } = useI18n()
  const [phase, setPhase] = useState<'closed' | 'choosing' | 'returning'>(
    'closed'
  )
  const trigger = useRef<HTMLElement | null>(null)
  if (
    !onOpenThread ||
    !actions?.onReply ||
    !actions.onDelete ||
    !canMoveToThread(message)
  )
    return { onMove: undefined, dialog: null, isHeld: false }
  const settle = (moving: Promise<MoveToThreadResult>): void => {
    void (async () => {
      settleMove(await moving, onOpenThread, t)
    })()
  }
  const onMove = (event: MouseEvent, from: HTMLElement | null): void => {
    if (!movesWithItsQuote(message)) {
      trigger.current = from
      setPhase('choosing')
      return
    }
    const input = event.detail > 0 ? 'pointer' : 'keyboard'
    settle(app.messages.moveToThread(roomId, message.id, input))
  }
  const cancel = (): void => {
    setPhase('returning')
    focusOnceClosed(trigger.current, () => {
      setPhase('closed')
    })
  }
  const dialog =
    phase === 'choosing' ? (
      <MoveToThreadDialog
        roomId={roomId}
        messageId={message.id}
        onPick={(threadId, input) => {
          setPhase('closed')
          settle(app.messages.moveToThread(roomId, message.id, input, threadId))
        }}
        onClose={cancel}
      />
    ) : null
  return { onMove, dialog, isHeld: phase !== 'closed' }
}

function focusOnceClosed(element: HTMLElement | null, done: () => void): void {
  requestAnimationFrame(() => {
    element?.focus()
    done()
  })
}

function settleMove(
  result: MoveToThreadResult,
  onOpenThread: (threadId: string) => void,
  t: Translate
): void {
  if (result.threadId) onOpenThread(result.threadId)
  if (result.ok) return
  notifyMessageFailed(
    t(
      result.error === 'original_kept'
        ? 'chat.moveToThreadOriginalKept'
        : 'chat.moveToThreadFailed'
    )
  )
}

export function moveToThreadItems(
  t: Translate,
  onMove: ((event: MouseEvent) => void) | undefined
): MessageToolbarMenuItem[] {
  if (!onMove) return []
  return [
    {
      label: t('chat.moveToThread'),
      icon: <Icon icon={Moveto} size={16} />,
      'data-testid': 'message-move-to-thread',
      onClick: onMove
    }
  ]
}
