import { type Forum, type ForumError } from '@/application/ports/Forum'
import {
  type ForumPost,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { computeAttachmentKind } from '@/domain/attachment'
import { type Result } from '@/domain/result'

export class InMemoryForum implements Forum {
  private readonly posts = new Map<string, ForumPost[]>()
  private readonly voters = new Map<string, Set<string>>()
  private clock = 0

  constructor(
    private readonly userId = '@me:test',
    rooms: readonly string[] = ['!room:test', '!other:test'],
    private readonly isModerator = true
  ) {
    for (const room of rooms) this.posts.set(room, [])
  }

  voteAs(userId: string, postId: string): void {
    const set = this.voters.get(postId) ?? new Set<string>()
    set.add(userId)
    this.voters.set(postId, set)
  }

  fetchPosts(roomId: string): Promise<readonly ForumPost[]> {
    return Promise.resolve(
      (this.posts.get(roomId) ?? []).map(post => {
        const voters = this.voters.get(post.id) ?? new Set<string>()
        return {
          ...post,
          votes: voters.size,
          voted: voters.has(this.userId)
        }
      })
    )
  }

  savePost(
    roomId: string,
    post: NewForumPost
  ): Promise<{ ok: true; postId: string } | { ok: false; error: ForumError }> {
    const posts = this.posts.get(roomId)
    if (!posts) return Promise.resolve({ ok: false, error: 'room_not_found' })
    this.clock += 1
    const id = `$post${String(this.clock)}`
    posts.push({
      id,
      title: post.title.trim(),
      kind: post.kind,
      body: post.text.trim(),
      authorId: this.userId,
      authorName: this.userId,
      createdAt: this.clock,
      votes: 0,
      voted: false,
      replyCount: 0,
      lastActivityAt: this.clock,
      status: null,
      tags: post.tags ?? [],
      image: post.image
        ? {
            kind: computeAttachmentKind(post.image.mimeType),
            name: post.image.name,
            mimeType: post.image.mimeType,
            size: post.image.data.length,
            isEncrypted: false,
            dimensions: post.image.dimensions ?? null,
            duration: null
          }
        : null
    })
    return Promise.resolve({ ok: true, postId: id })
  }

  fetchCanSetStatus(roomId: string): Promise<boolean> {
    return Promise.resolve(this.isModerator && this.posts.has(roomId))
  }

  saveVote(
    roomId: string,
    postId: string,
    voted: boolean
  ): Promise<Result<ForumError>> {
    if (!this.posts.has(roomId)) {
      return Promise.resolve({ ok: false, error: 'room_not_found' })
    }
    const set = this.voters.get(postId) ?? new Set<string>()
    if (voted) set.add(this.userId)
    else set.delete(this.userId)
    this.voters.set(postId, set)
    return Promise.resolve({ ok: true })
  }

  saveStatus(
    roomId: string,
    postId: string,
    status: ForumStatus
  ): Promise<Result<ForumError>> {
    const post = this.posts.get(roomId)?.find(p => p.id === postId)
    if (!this.posts.has(roomId)) {
      return Promise.resolve({ ok: false, error: 'room_not_found' })
    }
    if (post) {
      this.clock += 1
      post.status = status
      post.replyCount += 1
      post.lastActivityAt = this.clock
    }
    return Promise.resolve({ ok: true })
  }
}
