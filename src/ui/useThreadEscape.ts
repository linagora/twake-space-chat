import { type KeyboardEventHandler } from 'react'

import { isEscapeClaimed, isFreeEscape } from '@/ds/escapeKey'

import { useChatApp } from './chatAppContext'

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
    event.preventDefault()
    app.tracking.trackUiAction(
      isExpanded
        ? { name: 'thread_window_expanded', roomId, isExpanded: false, input }
        : { name: 'thread_window_minimized', roomId, isMinimized: true, input }
    )
    event.currentTarget
      .querySelector<HTMLElement>('[data-testid="thread-minimize"]')
      ?.focus()
    leave?.()
  }
}
