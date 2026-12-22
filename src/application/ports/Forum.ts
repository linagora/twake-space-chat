import {
  type ForumPost,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { type Result } from '@/domain/result'

export type ForumError = 'room_not_found' | 'request_failed'

export interface Forum {
  fetchPosts(roomId: string): Promise<readonly ForumPost[]>
  fetchCanSetStatus(roomId: string): Promise<boolean>
  savePost(
    roomId: string,
    post: NewForumPost
  ): Promise<{ ok: true; postId: string } | { ok: false; error: ForumError }>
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
