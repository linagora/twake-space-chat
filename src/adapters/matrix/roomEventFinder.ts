import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

/**
 * The events a room points to (a pin, the card of a meeting): from its
 * timeline when held there, else fetched from the server once and kept.
 * Used by MatrixPins and MatrixRoomMeetings.
 */
export class RoomEventFinder {
  readonly #client: MatrixClient
  /** Events out of the timeline, fetched once. */
  readonly #fetched = new Map<string, MatrixEvent>()

  constructor(client: MatrixClient) {
    this.#client = client
  }

  /** The event, decrypted if it can be; null when the server has none. */
  async find(roomId: string, eventId: string): Promise<MatrixEvent | null> {
    const held =
      this.#client.getRoom(roomId)?.findEventById(eventId) ??
      this.#fetched.get(eventId)
    if (held) return held
    try {
      const event = this.#client.getEventMapper()(
        await this.#client.fetchRoomEvent(roomId, eventId)
      )
      await this.#client.decryptEventIfNeeded(event)
      this.#fetched.set(eventId, event)
      return event
      // eslint-disable-next-line no-restricted-syntax -- expected: an event gone or never readable is shown as such by the caller
    } catch {
      return null
    }
  }
}
