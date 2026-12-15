import {
  type IEvent,
  type MatrixClient,
  type MatrixEvent,
  Method
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

/**
 * The events a room points to (a pin, the card of a meeting): from its
 * timeline when held there, else fetched from the server once and kept.
 * Used by MatrixPins and MatrixRoomMeetings.
 */
export class RoomEventFinder {
  readonly #client: MatrixClient
  /** Events out of the timeline, fetched once; by room, then event. */
  readonly #fetched = new Map<string, MatrixEvent>()

  constructor(client: MatrixClient) {
    this.#client = client
  }

  /** An event fetched earlier, without a request. */
  fetched(roomId: string, eventId: string): MatrixEvent | undefined {
    return this.#fetched.get(`${roomId}|${eventId}`)
  }

  /**
   * Asks the server for the event, decrypted if it can be; throws on any
   * error. With `timeoutMs` a request the network holds ends there.
   */
  async fetch(
    roomId: string,
    eventId: string,
    timeoutMs?: number
  ): Promise<MatrixEvent> {
    const raw = timeoutMs
      ? await this.#client.http.authedRequest<IEvent>(
          Method.Get,
          `/rooms/${encodeURIComponent(roomId)}/event/${encodeURIComponent(eventId)}`,
          undefined,
          undefined,
          { localTimeoutMs: timeoutMs }
        )
      : await this.#client.fetchRoomEvent(roomId, eventId)
    const event = this.#client.getEventMapper()(raw)
    await this.#client.decryptEventIfNeeded(event)
    this.#fetched.set(`${roomId}|${eventId}`, event)
    return event
  }

  /** The event, decrypted if it can be; null when the server has none. */
  async find(roomId: string, eventId: string): Promise<MatrixEvent | null> {
    const held =
      this.#client.getRoom(roomId)?.findEventById(eventId) ??
      this.fetched(roomId, eventId)
    if (held) return held
    try {
      return await this.fetch(roomId, eventId)
    } catch (error) {
      ignoreExpected(
        error,
        'an event gone or never readable is shown as such by the caller'
      )
      return null
    }
  }
}
