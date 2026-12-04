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

/**
 * « Move to thread » of a message of the user sent in the conversation that
 * belonged in a thread. A reply whose quoted message still stands moves at
 * once into the thread of that message (D771); any other message opens
 * `MoveToThreadDialog`, where the user chooses the thread. Either way
 * `app.messages.moveToThread` copies it there and deletes the original, then
 * the thread opens.
 *
 * How it works: a hook with one piece of local state, the phase of the
 * dialog (closed, choosing, giving the focus back); it answers the click handler of the menu item, or `undefined` where
 * the move is not offered, so that the menu shows no item there rather than a
 * disabled one, and the dialog to render (null while closed). Offered on a
 * message `canMoveToThread` accepts, in the main timeline (`onOpenThread`:
 * absent inside a thread), where the user may post (`onReply`) and delete it
 * (`onDelete`). A failure says so in the toast of the design system; an
 * original that could not be deleted still opens the thread, the copy being
 * there. Closed without a move, the dialog gives the focus back to the « … »
 * of the message, handed to `onMove` by the menu and kept in a ref; `isHeld`
 * keeps the message engaged until then (`useHoldEngaged`), so that the « … »
 * is still there to take it.
 *
 * Used by: MessageItem (the « … » menu of a message, `MessageToolbarFor`).
 */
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
  // « returning »: closed without a move, until the « … » has the focus
  // back; the message keeps its toolbar meanwhile, where that « … » lives
  const [phase, setPhase] = useState<'closed' | 'choosing' | 'returning'>(
    'closed'
  )
  // The « … » of the message: the menu, opened with the pointer, gave the
  // focus back to nothing, so the dialog has nothing to restore by itself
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
    // The Enter of the keyboard on a menu item clicks with `detail` 0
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

/**
 * Focuses `element` at the next frame, then calls `done`: once the focus trap
 * of the closed dialog is gone, or it takes the focus back (as
 * RoomHeaderMenuItems waits for its menu).
 */
function focusOnceClosed(element: HTMLElement | null, done: () => void): void {
  requestAnimationFrame(() => {
    element?.focus()
    done()
  })
}

/** Opens the thread the copy went to, and says in a toast what failed. */
function settleMove(
  result: MoveToThreadResult,
  onOpenThread: (threadId: string) => void,
  t: Translate
): void {
  // Set on success, and on an original that could not be deleted: the copy
  // is in the thread all the same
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

/**
 * The « Move to thread » item of the « … » menu, built from the handler of
 * `useMoveToThread`: none without it.
 *
 * Used by: MessageToolbarFor, in the section of « Start a thread ».
 */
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
