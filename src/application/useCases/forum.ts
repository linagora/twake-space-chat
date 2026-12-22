import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type Forum, type ForumError } from '@/application/ports/Forum'
import { isAfterDeletion } from '@/domain/deletedChats'
import {
  MAX_FORUM_TAGS,
  MAX_FORUM_TAG_LENGTH,
  normalizeForumTags,
  type ForumPost,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export const MAX_TITLE_LENGTH = 200

export type CreatePostError =
  | ForumError
  | 'empty_title'
  | 'title_too_long'
  | 'too_many_tags'
  | 'tag_too_long'

export type CreatePost = (
  roomId: string,
  post: NewForumPost,
  input: InputMethod
) => Promise<
  { ok: true; postId: string } | { ok: false; error: CreatePostError }
>

export type ToggleVote = (
  roomId: string,
  post: ForumPost,
  input: InputMethod
) => Promise<Result<ForumError>>

export type SetStatus = (
  roomId: string,
  postId: string,
  status: ForumStatus,
  input: InputMethod
) => Promise<Result<ForumError>>

export interface ForumUseCases {
  createPost: CreatePost
  toggleVote: ToggleVote
  setStatus: SetStatus
  fetchPosts: (roomId: string) => Promise<readonly ForumPost[]>
  fetchCanSetStatus: (roomId: string) => Promise<boolean>
}

const NO_FORUM: Forum = {
  fetchPosts: () => Promise.resolve([]),
  fetchCanSetStatus: () => Promise.resolve(false),
  savePost: () => Promise.resolve({ ok: false, error: 'room_not_found' }),
  saveVote: () => Promise.resolve({ ok: false, error: 'room_not_found' }),
  saveStatus: () => Promise.resolve({ ok: false, error: 'room_not_found' })
}

function titleError(title: string): 'empty_title' | 'title_too_long' | null {
  const length = title.trim().length
  if (length === 0) return 'empty_title'
  return length > MAX_TITLE_LENGTH ? 'title_too_long' : null
}

function tagsError(
  tags: readonly string[]
): 'too_many_tags' | 'tag_too_long' | null {
  if (tags.length > MAX_FORUM_TAGS) return 'too_many_tags'
  return tags.some(tag => tag.length > MAX_FORUM_TAG_LENGTH)
    ? 'tag_too_long'
    : null
}

function makeCreatePost(forum: Forum, analytics: Analytics): CreatePost {
  return async (roomId, post, input) => {
    const tags = normalizeForumTags(post.tags ?? [])
    const refused = titleError(post.title) ?? tagsError(tags)
    if (refused) return { ok: false, error: refused }
    return tracked(
      analytics,
      { name: 'forum_post_created', roomId, kind: post.kind, input },
      () => forum.savePost(roomId, { ...post, tags }),
      errorCode => ({ name: 'forum_post_create_failed', roomId, errorCode })
    )
  }
}

export function makeForum(deps: {
  forum?: Forum
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
  analytics: Analytics
}): ForumUseCases {
  const { forum = NO_FORUM, accountPrefs, analytics } = deps

  return {
    createPost: makeCreatePost(forum, analytics),
    toggleVote: (roomId, post, input) =>
      tracked(
        analytics,
        { name: 'forum_vote_toggled', roomId, isVoted: !post.voted, input },
        () => forum.saveVote(roomId, post.id, !post.voted),
        errorCode => ({ name: 'forum_vote_failed', roomId, errorCode })
      ),
    setStatus: (roomId, postId, status, input) =>
      tracked(
        analytics,
        { name: 'forum_status_set', roomId, status, input },
        () => forum.saveStatus(roomId, postId, status),
        errorCode => ({ name: 'forum_status_failed', roomId, errorCode })
      ),
    fetchPosts: async roomId => {
      const [posts, deleted] = await Promise.all([
        forum.fetchPosts(roomId),
        accountPrefs.fetchDeletedChats()
      ])
      return posts.filter(post =>
        isAfterDeletion(deleted, roomId, post.lastActivityAt)
      )
    },
    fetchCanSetStatus: roomId => forum.fetchCanSetStatus(roomId)
  }
}
