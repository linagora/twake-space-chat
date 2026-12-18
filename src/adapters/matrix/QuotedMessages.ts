import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type Message } from '@/domain/message'

import { RoomEventFinder } from './roomEventFinder'
import { loadedRoom } from './roomMembers'

export class QuotedMessages {
  readonly #client: MatrixClient
  readonly #events: RoomEventFinder
  readonly #notify: (roomId: string) => void
  readonly #asked = new Set<string>()

  constructor(client: MatrixClient, notify: (roomId: string) => void) {
    this.#client = client
    this.#events = new RoomEventFinder(client)
    this.#notify = notify
  }

  found(roomId: string): (eventId: string) => MatrixEvent | undefined {
    return eventId => this.#events.fetched(roomId, eventId)
  }

  ask(roomId: string, messages?: readonly Message[]): void {
    const asking: Promise<boolean>[] = []
    for (const { replyTo } of messages ?? []) {
      if (replyTo?.senderName !== null || replyTo.isDeleted) continue
      const key = `${roomId}|${replyTo.messageId}`
      if (this.#asked.has(key)) continue
      this.#asked.add(key)
      asking.push(this.#askOne(roomId, replyTo.messageId, key))
    }
    if (asking.length > 0) void this.#settle(roomId, asking)
  }

  async #settle(roomId: string, asking: Promise<boolean>[]): Promise<void> {
    const results = await Promise.all(asking)
    if (results.includes(true)) this.#notify(roomId)
  }

  async #askOne(
    roomId: string,
    eventId: string,
    key: string
  ): Promise<boolean> {
    try {
      const event = await this.#events.fetch(
        roomId,
        eventId,
        REQUEST_TIMEOUT_MS
      )
      const sender = event.getSender()
      if (sender && !this.#client.getRoom(roomId)?.getMember(sender)) {
        await loadedRoom(this.#client, roomId)
      }
      return true
    } catch (error) {
      const status = (error as { httpStatus?: number }).httpStatus
      if (status !== 404 && status !== 403) this.#asked.delete(key)
      return false
    }
  }
}
