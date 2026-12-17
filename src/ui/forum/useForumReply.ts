import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type Mention } from '@/domain/mention'

import { useChatApp } from '../chatAppContext'
import { chatKeys } from '../queries'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { forumKeys } from './queries'

/**
 * Replies in the thread of a post, never in the room. Both the thread and
 * the posts (their count of replies) are read again once it is sent.
 * Used by: ForumPostPane.
 */
export function useForumReply(
  roomId: string,
  postId: string
): { reply: (text: string, mentions: readonly Mention[]) => void } {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async ({
      text,
      mentions
    }: {
      text: string
      mentions: readonly Mention[]
    }) => {
      const result = await app.threads.replyInThread(roomId, postId, text, {
        input: 'keyboard',
        mentions
      })
      if (!result.ok) throw new Error(result.error)
    },
    onError: () => {
      showToast({ message: t('forum.replyFailed'), isError: true })
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: chatKeys.thread(accountKey, roomId, postId)
        }),
        queryClient.invalidateQueries({
          queryKey: forumKeys.posts(accountKey, roomId)
        })
      ])
  })
  return {
    reply: (text, mentions) => {
      mutation.mutate({ text, mentions })
    }
  }
}
