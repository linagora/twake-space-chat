import {
  type IEvent,
  type MatrixClient,
  type MatrixEvent,
  Method
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

export class RoomEventFinder {
  readonly #client: MatrixClient
  readonly #fetched = new Map<string, MatrixEvent>()

  constructor(client: MatrixClient) {
    this.#client = client
  }

  fetched(roomId: string, eventId: string): MatrixEvent | undefined {
    return this.#fetched.get(`${roomId}|${eventId}`)
  }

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
