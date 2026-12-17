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
  options: { query: string; filter: ForumFilter; sort: ForumSort }
): { shown: ForumPost[]; closeCount: number | null } {
  const isSearching = options.query.trim().length >= MIN_SEARCH_LENGTH
  const close = isSearching ? findSimilarPosts(posts, options.query) : null
  return {
    shown: sortForumPosts(
      filterForumPosts(close ?? posts, options.filter),
      options.sort
    ),
    closeCount: close?.length ?? null
  }
}
