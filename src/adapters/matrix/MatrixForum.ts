import {
  EventType,
  MsgType,
  RelationType,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom,
  type Thread
} from 'matrix-js-sdk'
import { type RoomMessageEventContent } from 'matrix-js-sdk/lib/@types/events'

import { type Forum, type ForumError } from '@/application/ports/Forum'
import { expected, ignoreExpected } from '@/domain/expected'
import { FORUM_STATUS_TYPE } from '@/domain/extensions'
import {
  buildForumPostContent,
  canSetForumStatus,
  parseForumRoot,
  parseForumTags,
  parseForumStatus,
  type ForumPost,
  type ForumPostMedia,
  type ForumStatus,
  type NewForumPost
} from '@/domain/forum'
import { type Result } from '@/domain/result'

import { liveState } from './liveState'
import { mainEventsOf } from './mainTimeline'
import { readAttachment, uploadAttachment } from './matrixAttachments'
import { displayNameOf } from './members'
import { isRoomEncrypted } from './roomEncryption'

const VOTE_KEY = '👍'

const isVoteOf =
  (userId: string | null) =>
  (event: MatrixEvent): boolean =>
    event.getSender() === userId

const isPostRoot = (event: MatrixEvent): boolean =>
  event.getType() === (EventType.RoomMessage as string) &&
  !event.isRedacted() &&
  !event.getRelation()

function threadSummary(
  thread: Thread | null,
  root: MatrixEvent
): Pick<ForumPost, 'replyCount' | 'lastActivityAt'> {
  return {
    replyCount: thread?.length ?? 0,
    lastActivityAt: thread?.replyToEvent?.getTs() ?? root.getTs()
  }
}

export class MatrixForum implements Forum {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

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
      ...threadSummary(room.getThread(id), root),
      status: parseForumStatus(
        liveState(room)?.getStateEvents(FORUM_STATUS_TYPE, id)?.getContent()
          .status
      ),
      image: readAttachment(root),
      tags: parseForumTags(root.getContent())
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
      const media = await this.#upload(roomId, post)
      const { msgtype, ...fields } = buildForumPostContent(post, media)
      const sent = await this.#client.sendMessage(roomId, {
        ...fields,
        msgtype: msgtype === 'm.image' ? MsgType.Image : MsgType.Text
      } as RoomMessageEventContent)
      return { ok: true, postId: sent.event_id }
    } catch (error) {
      ignoreExpected(error, 'the result tells the user the post did not go')
      return { ok: false, error: 'request_failed' }
    }
  }

  async #upload(
    roomId: string,
    { image }: NewForumPost
  ): Promise<ForumPostMedia | undefined> {
    if (!image) return undefined
    const { url, file, info } = await uploadAttachment(
      this.#client,
      image,
      await isRoomEncrypted(this.#client, roomId)
    )
    return { url, file, info: info as object }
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
