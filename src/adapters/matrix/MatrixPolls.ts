import { EventTimeline, Method, type MatrixClient } from 'matrix-js-sdk'

import { type Polls, type SavePollError } from '@/application/ports/Polls'
import { type Result } from '@/domain/result'

import {
  buildPollEnd,
  buildPollResponse,
  buildPollStart,
  POLL_END,
  POLL_RESPONSE,
  POLL_START
} from './polls'

const POWER_LEVELS = 'm.room.power_levels'
const RESPONSE_TYPES = [POLL_RESPONSE, 'm.poll.response']

/** Sends the events of a poll; the SDK encrypts them in an encrypted room. */
export class MatrixPolls implements Polls {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  async #send(
    roomId: string,
    type: string,
    content: Record<string, unknown>
  ): Promise<Result<SavePollError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      // The SDK types the content of the events it knows only
      await this.#client.sendEvent(roomId, type as never, content as never)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  /**
   * A broadcast room where the user may change power levels lets everyone
   * vote (D54); best effort, the poll goes out anyway.
   */
  async #openVotes(roomId: string): Promise<void> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    const state = room?.getLiveTimeline().getState(EventTimeline.FORWARDS)
    const levels = state?.getStateEvents(POWER_LEVELS, '')
    if (!room || !userId || !levels) return
    const content = levels.getContent<{
      events?: Record<string, number>
      events_default?: number
      users_default?: number
    }>()
    const events = content.events ?? {}
    const isBroadcast =
      (events['m.room.message'] ?? content.events_default ?? 0) >
      (content.users_default ?? 0)
    const closed = RESPONSE_TYPES.filter(
      type => (events[type] ?? content.events_default ?? 0) > 0
    )
    if (
      !isBroadcast ||
      closed.length === 0 ||
      state?.maySendStateEvent(POWER_LEVELS, userId) !== true
    ) {
      return
    }
    try {
      await this.#client.sendStateEvent(
        roomId,
        POWER_LEVELS as never,
        {
          ...content,
          events: { ...events, ...Object.fromEntries(closed.map(t => [t, 0])) }
        } as never,
        ''
      )
    } catch {
      // The members who cannot vote see why
    }
  }

  async saveStart(
    roomId: string,
    question: string,
    answers: readonly string[]
  ): Promise<Result<SavePollError>> {
    await this.#openVotes(roomId)
    return this.#send(roomId, POLL_START, buildPollStart(question, answers))
  }

  async saveResponse(
    roomId: string,
    pollId: string,
    answerId: string
  ): Promise<Result<SavePollError>> {
    const content = buildPollResponse(pollId, answerId)
    const room = this.#client.getRoom(roomId)
    if (!room?.hasEncryptionStateEvent()) {
      return this.#send(roomId, POLL_RESPONSE, content)
    }
    // Unencrypted even here (D54): the server checks the type against the
    // power levels, which an encrypted event hides. Only the id of the
    // answer leaks, not the question nor the answers.
    try {
      await this.#client.http.authedRequest(
        Method.Put,
        `/rooms/${encodeURIComponent(roomId)}/send/${POLL_RESPONSE}/${this.#client.makeTxnId()}`,
        undefined,
        content
      )
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  saveEnd(roomId: string, pollId: string): Promise<Result<SavePollError>> {
    return this.#send(roomId, POLL_END, buildPollEnd(pollId))
  }
}
