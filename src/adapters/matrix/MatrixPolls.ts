import { EventType, Method, type MatrixClient } from 'matrix-js-sdk'

import { type Polls, type SavePollError } from '@/application/ports/Polls'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'

import { liveState } from './liveState'
import {
  buildPollEdit,
  buildPollEnd,
  buildPollResponse,
  buildPollStart,
  POLL_END,
  POLL_RESPONSE,
  POLL_START,
  RESPONSE_TYPES
} from './polls'
import { readEventPowerLevel, readPowerLevel } from './powerLevels'
import { isRoomEncrypted } from './roomEncryption'
import { markedSentByOwner } from './sentByOwner'

/** Sends the events of a poll; the SDK encrypts them in an encrypted room. */
export class MatrixPolls implements Polls {
  readonly #client: MatrixClient
  readonly #isSupervised: boolean

  constructor(client: MatrixClient, options: { isSupervised?: boolean } = {}) {
    this.#client = client
    this.#isSupervised = options.isSupervised === true
  }

  async #send(
    roomId: string,
    type: typeof POLL_START | typeof POLL_RESPONSE | typeof POLL_END,
    content: Record<string, unknown>
  ): Promise<Result<SavePollError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      await this.#client.sendEvent(
        roomId,
        type,
        markedSentByOwner(content, this.#isSupervised)
      )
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
    const state = liveState(room)
    const levels = state?.getStateEvents(EventType.RoomPowerLevels, '')
    if (!room || !userId || !levels) return
    const content = levels.getContent<Record<string, unknown>>()
    const isBroadcast =
      readEventPowerLevel(content, EventType.RoomMessage) >
      readPowerLevel(content, 'users_default')
    const closed = RESPONSE_TYPES.filter(
      type => readEventPowerLevel(content, type) > 0
    )
    if (
      !isBroadcast ||
      closed.length === 0 ||
      state?.maySendStateEvent(EventType.RoomPowerLevels, userId) !== true
    ) {
      return
    }
    try {
      await this.#client.sendStateEvent(
        roomId,
        EventType.RoomPowerLevels,
        {
          ...content,
          events: {
            ...(isRecord(content.events) ? content.events : {}),
            ...Object.fromEntries(closed.map(t => [t, 0]))
          }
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
    answers: readonly string[],
    maxSelections: number,
    isAnonymous: boolean
  ): Promise<Result<SavePollError>> {
    await this.#openVotes(roomId)
    return this.#send(
      roomId,
      POLL_START,
      buildPollStart(question, answers, maxSelections, isAnonymous)
    )
  }

  saveEdit(
    roomId: string,
    pollId: string,
    question: string,
    answers: readonly string[],
    maxSelections: number,
    isAnonymous: boolean
  ): Promise<Result<SavePollError>> {
    return this.#send(
      roomId,
      POLL_START,
      buildPollEdit(pollId, question, answers, maxSelections, isAnonymous)
    )
  }

  async saveResponse(
    roomId: string,
    pollId: string,
    answerIds: readonly string[]
  ): Promise<Result<SavePollError>> {
    const content = markedSentByOwner(
      buildPollResponse(pollId, answerIds),
      this.#isSupervised
    )
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    // Encrypted as any event of an encrypted room (D422), when the user may
    // send one
    const mayEncrypt =
      userId !== null &&
      liveState(room)?.maySendEvent(EventType.RoomMessageEncrypted, userId) ===
        true
    if (!(await isRoomEncrypted(this.#client, roomId)) || mayEncrypt) {
      return this.#send(roomId, POLL_RESPONSE, content)
    }
    // In the clear where only votes are open (a broadcast, D54): the server
    // checks the type against the power levels, which an encrypted event
    // hides. Only the id of the answer leaks, not the question nor the
    // answers.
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
