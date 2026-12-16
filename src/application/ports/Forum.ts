import {
  type ForumPost,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { type Result } from '@/domain/result'

export type ForumError = 'room_not_found' | 'request_failed'

/** The forum rooms: posts, the votes for them and their status. */
export interface Forum {
  /** Every post of the room, replied to or not, in no set order. */
  fetchPosts(roomId: string): Promise<readonly ForumPost[]>
  /** Whether the user may give a status: the room asks a moderator level. */
  fetchCanSetStatus(roomId: string): Promise<boolean>
  savePost(
    roomId: string,
    post: NewForumPost
  ): Promise<{ ok: true; postId: string } | { ok: false; error: ForumError }>
  /** Idempotent: voting twice is one vote, taking back an absent one is nothing. */
  saveVote(
    roomId: string,
    postId: string,
    voted: boolean
  ): Promise<Result<ForumError>>
  saveStatus(
    roomId: string,
    postId: string,
    status: ForumStatus
  ): Promise<Result<ForumError>>
}
