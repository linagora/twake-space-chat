import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { type NotificationLevel } from '@/domain/notifications'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

/**
 * The notification level of a room as the user should see it, and the way to
 * change it.
 *
 * The level chosen shows at once: it is kept in a state of its own from the
 * click, since the homeserver may answer late and the view read after a
 * success still reads the old push rules, which only come back with the sync.
 * The kept level is dropped once the view says the same, so that a later
 * change from another device shows. A refusal puts the level before the
 * click back and says so in an error toast.
 *
 * Used by: InfoPanel (« More » of the room info), RoomHeaderMenu (Mute).
 *
 * @param viewLevel the level the view of the room read, undefined while loading
 */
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
  // The view caught up: from here on it is the truth again. A state changed
  // during render, not in an Effect: React renders the hook again at once,
  // before its children.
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
      // An earlier accepted level the view has not read yet: where a
      // refusal goes back to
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
