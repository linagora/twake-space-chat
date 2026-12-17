import { queryOptions } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'

export const forumKeys = {
  posts: (accountKey: string, roomId: string) =>
    ['forum-posts', accountKey, roomId] as const,
  canSetStatus: (accountKey: string, roomId: string) =>
    ['forum-can-set-status', accountKey, roomId] as const
}

export const forumPostsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: forumKeys.posts(accountKey, roomId),
    queryFn: () => app.forum.fetchPosts(roomId)
  })

export const canSetStatusQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: forumKeys.canSetStatus(accountKey, roomId),
    queryFn: () => app.forum.fetchCanSetStatus(roomId)
  })
