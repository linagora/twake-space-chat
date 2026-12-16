import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type ForumPost } from '@/domain/forum'

import { useChatApp } from '../chatAppContext'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { forumKeys } from './queries'

/**
 * The vote of the user on a post, a toggle: the posts are read again once the
 * server has answered, so the count and the pressed state are its own. A
 * refusal leaves the post as it was and is told in an error toast.
 * Used by: ForumView (the vote of a row), ForumPostPane (« Me too »).
 */
export function useForumVote(roomId: string): {
  vote: (post: ForumPost) => void
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (post: ForumPost) => {
      const result = await app.forum.toggleVote(roomId, post, 'pointer')
      if (!result.ok) throw new Error(result.error)
    },
    onError: () => {
      showToast({ message: t('forum.voteFailed'), isError: true })
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: forumKeys.posts(accountKey, roomId)
      })
  })
  return { vote: mutation.mutate }
}
