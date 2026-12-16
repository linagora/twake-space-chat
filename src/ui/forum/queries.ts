import { queryOptions } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'

// Keys start with the feature, then the account (twake-react-app section 4)
export const forumKeys = {
  posts: (accountKey: string, roomId: string) =>
    ['forum-posts', accountKey, roomId] as const,
  canSetStatus: (accountKey: string, roomId: string) =>
    ['forum-can-set-status', accountKey, roomId] as const
}

/** The posts of a forum room: its list, and the open post, read from the same cache. */
export const forumPostsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: forumKeys.posts(accountKey, roomId),
    queryFn: () => app.forum.fetchPosts(roomId)
  })

/** Whether the user may give a status in the room (its power levels). */
export const canSetStatusQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: forumKeys.canSetStatus(accountKey, roomId),
    queryFn: () => app.forum.fetchCanSetStatus(roomId)
  })
