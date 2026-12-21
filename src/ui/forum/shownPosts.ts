import {
  filterForumPosts,
  findSimilarPosts,
  sortForumPosts,
  type ForumFilter,
  type ForumPost,
  type ForumSort
} from '@/domain/forum'

export const MIN_SEARCH_LENGTH = 3

export function listForum(
  posts: readonly ForumPost[],
  options: {
    query: string
    filter: ForumFilter
    sort: ForumSort
    hidesDone: boolean
  }
): { shown: ForumPost[]; closeCount: number | null } {
  const isSearching = options.query.trim().length >= MIN_SEARCH_LENGTH
  const close = isSearching ? findSimilarPosts(posts, options.query) : null
  const isHidingDone =
    options.hidesDone && !isSearching && options.filter !== 'closed'
  const listed = filterForumPosts(close ?? posts, options.filter)
  return {
    shown: sortForumPosts(
      isHidingDone ? listed.filter(post => post.status !== 'done') : listed,
      options.sort
    ),
    closeCount: close?.length ?? null
  }
}
