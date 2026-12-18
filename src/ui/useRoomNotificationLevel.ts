import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { type NotificationLevel } from '@/domain/notifications'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

export function useRoomNotificationLevel(
  roomId: string,
  viewLevel: NotificationLevel | undefined
): {
  level: NotificationLevel | undefined
  isSaving: boolean
  choose: (level: NotificationLevel) => void
} {
  const { app, accountKey } = useChatApp()
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState<NotificationLevel | null>(null)
  if (chosen === viewLevel) setChosen(null)
  const save = useMutation({
    mutationFn: async (level: NotificationLevel) => {
      const result = await app.rooms.setNotificationLevel(
        roomId,
        level,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onMutate: level => {
      setChosen(level)
      return chosen
    },
    onError: (error, _level, previous) => {
      setChosen(previous ?? null)
      showActionFailed(t, error.message)
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
  })
  return {
    level: chosen ?? viewLevel,
    isSaving: save.isPending,
    choose: save.mutate
  }
}
