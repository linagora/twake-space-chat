import { type KeyboardEventHandler } from 'react'

import { isEscapeClaimed, isFreeEscape } from '@/ds/escapeKey'

import { useChatApp } from './chatAppContext'

/**
 * The `onKeyDown` of the root of a thread: Escape pressed anywhere inside
 * leaves the thread without closing it (D762).
 *
 * React calls the handler of the root for every key pressed under it, the
 * menus and dialogs the thread opened included (their events bubble through
 * the React tree, not the page). So an Escape that something else uses is
 * left alone: one a field handled, one pressed in a menu or a dialog
 * (`isFreeEscape`), one a listener on the page will take (`isEscapeClaimed`:
 * the selection of messages, the side pane floating over the thread). The
 * window folds and the focus goes to the button that opens it again;
 * expanded, the caller puts the thread back in its window, folded.
 *
 * Used by: ThreadPanel
 *
 * @param isFolded - A folded window ignores Escape.
 * @param leave - Folds the open window, or sends the expanded thread to its
 * window, folded. The hook says it to the analytics, as a key (`ThreadPanel`
 * says the presses of its buttons).
 */
export function useThreadEscape({
  roomId,
  isFolded,
  isExpanded,
  leave
}: {
  roomId: string
  isFolded: boolean
  isExpanded: boolean
  leave?: () => void
}): KeyboardEventHandler<HTMLElement> {
  const { app } = useChatApp()
  const input = 'keyboard'
  return event => {
    const isMine = isFreeEscape(event.nativeEvent, event.currentTarget)
    if (isFolded || !isMine || isEscapeClaimed()) return
    // Taken: the side pane and the cards behind do not close on it too
    event.preventDefault()
    app.tracking.trackUiAction(
      isExpanded
        ? { name: 'thread_window_expanded', roomId, isExpanded: false, input }
        : { name: 'thread_window_minimized', roomId, isMinimized: true, input }
    )
    // Before the fold hides the field the focus is in: the same button opens
    // the window again. The expanded thread has no such button: its caller
    // moves the caret to the room
    event.currentTarget
      .querySelector<HTMLElement>('[data-testid="thread-minimize"]')
      ?.focus()
    leave?.()
  }
}
