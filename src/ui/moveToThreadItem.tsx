import { Icon, Moveto } from '@linagora/twake-icons'

import { type InputMethod } from '@/application/analytics/events'
import { type MoveToThreadResult } from '@/application/useCases/moveToThread'
import { type Message } from '@/domain/message'
import { canMoveToThread } from '@/domain/moveToThread'
import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'

import { notifyMessageFailed } from './MessageDialogs'
import { useChatApp } from './chatAppContext'
import { type Translate, useI18n } from './useI18n'
import { type MessageActions } from './useMessageActions'

/**
 * « Move to thread » of a reply sent in the conversation that belonged in a
 * thread: the click asks `app.messages.moveToThread` to copy it into the
 * thread of the message it quotes and delete the original, then opens that
 * thread. A plain hook (contexts only, no state): it answers the click
 * handler, or `undefined` where the move is not offered, so that the menu
 * shows no item there rather than a disabled one.
 *
 * Offered on a message `canMoveToThread` accepts, in the main timeline
 * (`onOpenThread`: absent inside a thread), where the user may post
 * (`onReply`) and delete it (`onDelete`). A failure says so in the toast of
 * the design system; an original that could not be deleted still opens the
 * thread, the copy being there.
 *
 * Used by: MessageItem (the « … » menu of a message, `MessageToolbarFor`).
 */
export function useMoveToThread(
  roomId: string,
  message: Message,
  actions: MessageActions | undefined,
  onOpenThread: ((threadId: string) => void) | undefined
): ((event: MouseEvent) => void) | undefined {
  const { app } = useChatApp()
  const { t } = useI18n()
  if (
    !onOpenThread ||
    !actions?.onReply ||
    !actions.onDelete ||
    !canMoveToThread(message)
  )
    return undefined
  const move = async (input: InputMethod): Promise<void> => {
    const result = await app.messages.moveToThread(roomId, message.id, input)
    settleMove(result, onOpenThread, t)
  }
  return event => {
    // The Enter of the keyboard on a menu item clicks with `detail` 0
    void move(event.detail > 0 ? 'pointer' : 'keyboard')
  }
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
