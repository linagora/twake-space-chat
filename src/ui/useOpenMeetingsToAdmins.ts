import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/**
 * Lets the admins of a room (any member of a direct message) associate
 * meetings with it, once, when the room opens: rooms made before the rule
 * get fixed when someone who may change their power levels opens them.
 *
 * How it works: an Effect keyed on the room calls the use case, which never
 * fails and does nothing unless the user may change the power levels and the
 * rule is not applied yet; once it settles, the meetings of the room are
 * read again so that « Associate a meeting » shows without a reload.
 *
 * Used by: ChatPane.
 */
export function useOpenMeetingsToAdmins(roomId: string): void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useEffect(() => {
    void app.meetings.openMeetingsToAdmins(roomId).then(() =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.roomMeetings(accountKey, roomId)
      })
    )
  }, [app, accountKey, roomId, queryClient])
}
