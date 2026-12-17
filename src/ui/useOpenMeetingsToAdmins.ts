import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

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
