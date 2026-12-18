import { useEffect, useSyncExternalStore } from 'react'

import { useChatApp } from '../chatAppContext'
import { isUserThere, subscribeUserThere } from '../useReadOnScreen'

// A forum shows no timeline, so useReadOnScreen never runs there (D949).
export function useReadForum(
  roomId: string,
  threadId: string,
  shown: unknown
): void {
  const { app } = useChatApp()
  const isThere = useSyncExternalStore(subscribeUserThere, isUserThere)
  useEffect(() => {
    if (shown === undefined || !isThere) return
    void app.rooms.readOnScreen(roomId, {
      threadId,
      shownId: null,
      orderedIds: [],
      isAtEnd: true,
      isOpening: true
    })
  }, [app, roomId, threadId, shown, isThere])
}
