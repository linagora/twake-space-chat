import {
  EventType,
  MatrixError,
  Method,
  type MatrixClient
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'

import {
  ASSISTANT_CONSENT_TYPE,
  ASSISTANT_REQUEST_TYPE,
  buildAnswerContent,
  readAnswers,
  type StoredAnswer
} from './assistantConsent'
import { liveState } from './liveState'
import { attempt } from './roomManagementSupport'
import { powerLevelsOf } from './roomPermissions'

/** The request to bring an assistant into a room, and the answers to it. */
export class AssistantRequests {
  readonly #client: MatrixClient
  /**
   * One answer at a time, each on the homeserver's copy of the answers: a
   * copy the sync has not brought back yet would put back an answer the user
   * took back (D156).
   */
  #queue: Promise<unknown> = Promise.resolve()

  constructor(client: MatrixClient) {
    this.#client = client
  }

  request(
    roomId: string,
    assistantId: string,
    requested: boolean
  ): Promise<Result<RoomManagementError>> {
    return attempt(async () => {
      // Every other member must be able to answer, in a room opened before
      // that right was given to all (D142)
      const room = this.#client.getRoom(roomId)
      const levels = room ? powerLevelsOf(room) : {}
      const events = (levels.events ?? {}) as Record<string, unknown>
      if (requested && room && events[ASSISTANT_CONSENT_TYPE] !== 0) {
        await this.#client.sendStateEvent(
          roomId,
          EventType.RoomPowerLevels,
          {
            ...levels,
            events: { ...events, [ASSISTANT_CONSENT_TYPE]: 0 }
          },
          ''
        )
      }
      await this.#client.sendStateEvent(
        roomId,
        ASSISTANT_REQUEST_TYPE,
        // The time makes each one a new event: the homeserver keeps the former
        // one when the content is the same
        { assistant_id: assistantId, requested, ts: Date.now() },
        // Keyed by its sender, which the homeserver enforces for a key that
        // is a user id: no one asks nor answers in the name of another
        this.#client.getSafeUserId()
      )
    })
  }

  answer(
    roomId: string,
    assistantId: string,
    accepted: boolean
  ): Promise<Result<RoomManagementError>> {
    const saved = this.#queue.then(() =>
      attempt(async () => {
        const userId = this.#client.getSafeUserId()
        await this.#client.sendStateEvent(
          roomId,
          ASSISTANT_CONSENT_TYPE,
          buildAnswerContent(
            await this.#ownAnswers(roomId, userId),
            assistantId,
            accepted,
            Date.now()
          ),
          userId
        )
      })
    )
    this.#queue = saved
    return saved
  }

  /**
   * The answers of the user in the room as the homeserver holds them now,
   * none before the first. Synapse gives the event with its time
   * (`format=event`); a server that gives only the content leaves the local
   * copy.
   */
  async #ownAnswers(roomId: string, userId: string): Promise<StoredAnswer[]> {
    try {
      const event = await this.#client.http.authedRequest<
        Record<string, unknown>
      >(
        Method.Get,
        `/rooms/${encodeURIComponent(roomId)}/state/${ASSISTANT_CONSENT_TYPE}/${encodeURIComponent(userId)}`,
        { format: 'event' }
      )
      const { content, origin_server_ts: ts } = event
      if (isRecord(content) && typeof ts === 'number') {
        return readAnswers(content, ts)
      }
    } catch (error) {
      if (error instanceof MatrixError && error.httpStatus === 404) return []
      throw error
    }
    const own = liveState(this.#client.getRoom(roomId))?.getStateEvents(
      ASSISTANT_CONSENT_TYPE,
      userId
    )
    return own ? readAnswers(own.getContent(), own.getTs()) : []
  }
}
