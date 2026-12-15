import {
  type EventTimeline,
  type EventTimelineSet,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { ignoreExpected } from '@/domain/expected'
import { type Result } from '@/domain/result'

import { eventsOf, mainTimelineOf } from './mainTimeline'

const PAGE_SIZE = 30

/**
 * The part of the main timeline a view reads, around a message far back when
 * it asks for one. The message is reached by one `GET /context`, made once:
 * the timeline it brings stays in the room, next to the latest messages until
 * a page joins them. Nothing about the view is kept here, the adapter being
 * shared by the tabs; only the requests under way, so that the reads of one
 * view ask once.
 */
export class TimelineChains {
  readonly #client: MatrixClient
  readonly #jumps = new Map<string, Promise<EventTimeline | null>>()

  constructor(client: MatrixClient) {
    this.#client = client
  }

  /**
   * The timelines to read, oldest first. For a message the server does not
   * know, or one of a thread, the latest messages.
   */
  async of(room: Room, anchorEventId?: string): Promise<EventTimeline[]> {
    const timeline = anchorEventId
      ? await this.#timelineOf(room, anchorEventId)
      : null
    return mainTimelineOf(room, timeline ?? undefined)
  }

  #timelineOf(room: Room, eventId: string): Promise<EventTimeline | null> {
    const set = room.getUnfilteredTimelineSet()
    const known = set.getTimelineForEvent(eventId)
    if (known) return Promise.resolve(known)
    const key = `${room.roomId} ${eventId}`
    const pending = this.#jumps.get(key)
    if (pending) return pending
    const jump = this.#jump(set, eventId).finally(() => {
      this.#jumps.delete(key)
    })
    this.#jumps.set(key, jump)
    return jump
  }

  async #jump(
    set: EventTimelineSet,
    eventId: string
  ): Promise<EventTimeline | null> {
    try {
      return await this.#client.getEventTimeline(set, eventId)
    } catch (error) {
      ignoreExpected(
        error,
        'a message the server does not know, or one we may not read, leaves the latest messages'
      )
      return null
    }
  }

  /**
   * A page above the oldest timeline of the view, or below its newest, read
   * (and searched) once its encrypted events are decrypted (an event that
   * cannot be is a notice, as in the room).
   */
  async paginate(
    room: Room,
    anchorEventId: string | undefined,
    backwards: boolean
  ): Promise<Result<FetchOlderMessagesError>> {
    const chain = await this.of(room, anchorEventId)
    const edge = backwards ? chain[0] : chain.at(-1)
    // Nothing lies below the latest messages
    if (!edge || (!backwards && !isDetached(room, chain))) return { ok: true }
    try {
      await this.#client.paginateEventTimeline(edge, {
        backwards,
        limit: PAGE_SIZE
      })
    } catch (error) {
      ignoreExpected(error, 'the caller is told by the result')
      return { ok: false, error: 'request_failed' }
    }
    await Promise.allSettled(
      eventsOf(await this.of(room, anchorEventId))
        .filter(event => event.shouldAttemptDecryption())
        .map(event => this.#client.decryptEventIfNeeded(event))
    )
    return { ok: true }
  }
}

/** The chain stops short of the latest messages. */
export const isDetached = (
  room: Room,
  chain: readonly EventTimeline[]
): boolean => !chain.includes(room.getLiveTimeline())
