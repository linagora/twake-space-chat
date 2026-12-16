import {
  EventType,
  MsgType,
  RelationType,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { type Forum, type ForumError } from '@/application/ports/Forum'
import { expected, ignoreExpected } from '@/domain/expected'
import { FORUM_POST_FIELD, FORUM_STATUS_TYPE } from '@/domain/extensions'
import {
  buildForumPostContent,
  canSetForumStatus,
  parseForumRoot,
  parseForumStatus,
  type ForumPost,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { type Result } from '@/domain/result'

import { liveState } from './liveState'
import { mainEventsOf } from './mainTimeline'
import { displayNameOf } from './members'

const VOTE_KEY = '👍'

const isVoteOf =
  (userId: string | null) =>
  (event: MatrixEvent): boolean =>
    event.getSender() === userId

/** A message of the main timeline: a post, whoever wrote it. */
const isPostRoot = (event: MatrixEvent): boolean =>
  event.getType() === (EventType.RoomMessage as string) &&
  !event.isRedacted() &&
  !event.getRelation()

/** A reply of a person: the notice of a status change is no reply. */
const isReply = (event: MatrixEvent): boolean =>
  event.getType() === (EventType.RoomMessage as string) &&
  !event.isRedacted() &&
  !(FORUM_STATUS_TYPE in event.getContent())

/** The posts of forum rooms, the 👍 on them and the status moderators give. */
export class MatrixForum implements Forum {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  /** The 👍 on a root, one event each. The server holds those the client has not loaded. */
  async #votesOn(roomId: string, postId: string): Promise<MatrixEvent[]> {
    const { events } = await this.#client
      .relations(roomId, postId, RelationType.Annotation, EventType.Reaction)
      .catch(
        expected('a post shows with no vote when the server cannot tell', {
          events: []
        })
      )
    return events.filter(
      event => event.getRelation()?.key === VOTE_KEY && !event.isRedacted()
    )
  }

  async #toPost(room: ClientRoom, root: MatrixEvent): Promise<ForumPost> {
    const id = root.getId() ?? ''
    const sender = root.getSender() ?? ''
    const replies = (room.getThread(id)?.events ?? []).filter(
      event => event.getId() !== id && isReply(event)
    )
    const voters = new Set(
      (await this.#votesOn(room.roomId, id)).map(vote => vote.getSender())
    )
    return {
      id,
      ...parseForumRoot(root.getContent()),
      authorId: sender,
      authorName: displayNameOf(room, sender),
      createdAt: root.getTs(),
      votes: voters.size,
      voted: voters.has(this.#client.getUserId() ?? ''),
      replyCount: replies.length,
      lastActivityAt: Math.max(root.getTs(), ...replies.map(r => r.getTs())),
      status: parseForumStatus(
        liveState(room)?.getStateEvents(FORUM_STATUS_TYPE, id)?.getContent()
          .status
      )
    }
  }

  async fetchPosts(roomId: string): Promise<readonly ForumPost[]> {
    const room = this.#client.getRoom(roomId)
    if (!room) return []
    return Promise.all(
      mainEventsOf(room)
        .filter(isPostRoot)
        .map(root => this.#toPost(room, root))
    )
  }

  fetchCanSetStatus(roomId: string): Promise<boolean> {
    const userId = this.#client.getUserId()
    const levels = liveState(this.#client.getRoom(roomId))
      ?.getStateEvents(EventType.RoomPowerLevels, '')
      ?.getContent<Record<string, unknown>>()
    return Promise.resolve(
      userId !== null &&
        levels !== undefined &&
        canSetForumStatus(levels, userId)
    )
  }

  async savePost(
    roomId: string,
    post: NewForumPost
  ): Promise<{ ok: true; postId: string } | { ok: false; error: ForumError }> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      const { body, [FORUM_POST_FIELD]: field } = buildForumPostContent(post)
      const content = {
        msgtype: MsgType.Text as const,
        body,
        [FORUM_POST_FIELD]: field
      }
      const sent = await this.#client.sendMessage(roomId, content)
      return { ok: true, postId: sent.event_id }
    } catch (error) {
      ignoreExpected(error, 'the result tells the user the post did not go')
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveVote(
    roomId: string,
    postId: string,
    voted: boolean
  ): Promise<Result<ForumError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      const mine = (await this.#votesOn(roomId, postId)).filter(
        isVoteOf(this.#client.getUserId())
      )
      if (voted && mine.length === 0) await this.#vote(roomId, postId)
      if (!voted) await this.#takeBack(roomId, mine)
      return { ok: true }
    } catch (error) {
      ignoreExpected(error, 'the result tells the user the vote did not go')
      return { ok: false, error: 'request_failed' }
    }
  }

  #vote(roomId: string, postId: string): Promise<unknown> {
    return this.#client.sendEvent(roomId, EventType.Reaction, {
      'm.relates_to': {
        rel_type: RelationType.Annotation,
        event_id: postId,
        key: VOTE_KEY
      }
    })
  }

  #takeBack(roomId: string, votes: readonly MatrixEvent[]): Promise<unknown> {
    return Promise.all(
      votes.map(vote => this.#client.redactEvent(roomId, vote.getId() ?? ''))
    )
  }

  async saveStatus(
    roomId: string,
    postId: string,
    status: ForumStatus
  ): Promise<Result<ForumError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      await this.#client.sendStateEvent(
        roomId,
        FORUM_STATUS_TYPE,
        { status },
        postId
      )
      // The followers of the thread are told; the notice is read back as no reply
      const notice = {
        msgtype: MsgType.Notice as const,
        body: `Status: ${status.replace('_', ' ')}`,
        [FORUM_STATUS_TYPE]: { status }
      }
      await this.#client.sendMessage(roomId, postId, notice)
      return { ok: true }
    } catch (error) {
      ignoreExpected(error, 'the result tells the user the status did not go')
      return { ok: false, error: 'request_failed' }
    }
  }
}
