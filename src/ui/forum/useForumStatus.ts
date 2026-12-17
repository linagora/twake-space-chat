import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type ForumStatus } from '@/domain/forum'

import { useChatApp } from '../chatAppContext'
import { chatKeys } from '../queries'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { forumKeys } from './queries'

/**
 * Gives a status to a post. The new status is read back with the posts, and
 * the thread is read again for the notice the server adds; a refusal is told
 * in a toast.
 * Used by: StatusMenu, ForumPostCard (« Mark as done »).
 */
export function useForumStatus(
  roomId: string,
  postId: string
): { give: (status: ForumStatus) => void } {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (next: ForumStatus) => {
      const result = await app.forum.setStatus(roomId, postId, next, 'pointer')
      if (!result.ok) throw new Error(result.error)
    },
    onError: () => {
      showToast({ message: t('forum.statusFailed'), isError: true })
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: forumKeys.posts(accountKey, roomId)
        }),
        queryClient.invalidateQueries({
          queryKey: chatKeys.thread(accountKey, roomId, postId)
        })
      ])
  })
  return { give: mutation.mutate }
}
