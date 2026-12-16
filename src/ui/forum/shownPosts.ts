import {
  filterForumPosts,
  findSimilarPosts,
  sortForumPosts,
  type ForumFilter,
  type ForumPost,
  type ForumSort
} from '@/domain/forum'

/** Under this many letters typed there is nothing to compare yet. */
export const MIN_SEARCH_LENGTH = 3

/**
 * What the list shows: the posts close to the search (all of them while it is
 * too short to compare), then the filter and the sort. `closeCount` is how
 * many posts were close, null while nothing is being searched: it says
 * « Already reported? » before a duplicate is posted.
 */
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
